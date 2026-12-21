import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../db.js";
import { ah, HttpError, parse } from "../lib/http.js";
import { auth, role } from "../lib/auth.js";
import { audit } from "../lib/audit.js";
import { emitJob } from "../realtime.js";
import { createPayout } from "../services/payouts.js";

const r = Router();
r.use(auth, role("ADMIN"));

r.get("/overview", ah(async (_req, res) => {
  const [paid, payouts, pending, jobs] = await Promise.all([
    prisma.payment.aggregate({ where: { status: "PAID" }, _sum: { amount: true } }),
    prisma.payout.aggregate({ _sum: { commission: true } }),
    prisma.payout.aggregate({ where: { status: { in: ["PENDING", "PROCESSING", "FAILED"] } }, _sum: { amount: true } }),
    prisma.job.groupBy({ by: ["status"], _count: true }),
  ]);
  const setting = await prisma.platformSetting.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
  res.json({ paymentsReceived: paid._sum.amount || 0, commissionEarned: payouts._sum.commission || 0, payoutsPending: pending._sum.amount || 0, commissionRate: setting.commissionRate, jobsByStatus: jobs });
}));

r.patch("/settings/commission", ah(async (req, res) => {
  const { commissionRate } = parse(z.object({ commissionRate: z.number().int().min(20).max(30) }), req.body);
  const setting = await prisma.platformSetting.upsert({ where: { id: 1 }, update: { commissionRate }, create: { id: 1, commissionRate } });
  await audit(req.user.id, "settings.commission_updated", { commissionRate });
  res.json({ commissionRate: setting.commissionRate });
}));

r.get("/reviewers", ah(async (_req, res) => {
  res.json(await prisma.user.findMany({ where: { role: "REVIEWER" }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, email: true, createdAt: true } }));
}));

r.post("/reviewers", ah(async (req, res) => {
  const data = parse(z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(12).max(100),
  }), req.body);
  const reviewer = await prisma.user.create({
    data: { name: data.name, email: data.email, passwordHash: await bcrypt.hash(data.password, 12), role: "REVIEWER" },
    select: { id: true, name: true, email: true, createdAt: true },
  });
  await audit(req.user.id, "reviewer.created", { reviewerId: reviewer.id, email: reviewer.email });
  res.status(201).json(reviewer);
}));

r.get("/transactions", ah(async (_req, res) => {
  res.json(await prisma.payment.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { payout: true, agreement: { select: { commissionRate: true, job: { select: { id: true, title: true } } } } } }));
}));

r.get("/disputes", ah(async (_req, res) => {
  res.json(await prisma.dispute.findMany({ orderBy: { createdAt: "desc" }, include: { job: { select: { id: true, title: true, customer: { select: { name: true } }, provider: { select: { name: true } } } } } }));
}));

r.post("/disputes/:jobId/resolve", ah(async (req, res) => {
  const { decision } = parse(z.object({ decision: z.enum(["release", "refund"]) }), req.body);
  const job = await prisma.job.findUnique({ where: { id: req.params.jobId }, include: { dispute: true, agreement: { include: { payment: { include: { payout: true } } } } } });
  if (!job?.dispute || job.dispute.status !== "OPEN" || job.status !== "DISPUTED") throw new HttpError(409, "There is no open dispute for this job");
  const payment = job.agreement?.payment;
  if (!payment || payment.status !== "PAID") throw new HttpError(409, "There is no captured payment for this job");

  if (decision === "release") {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.dispute.updateMany({ where: { id: job.dispute.id, status: "OPEN" }, data: { status: "RELEASED", resolvedAt: new Date() } });
      if (!claimed.count) throw new HttpError(409, "This dispute has already been resolved");
      const completed = await tx.job.updateMany({ where: { id: job.id, status: "DISPUTED" }, data: { status: "COMPLETED" } });
      if (!completed.count) throw new HttpError(409, "This job is no longer disputed");
      await tx.providerProfile.update({ where: { userId: job.providerId }, data: { jobsDone: { increment: 1 } } });
      await tx.message.create({ data: { jobId: job.id, kind: "SYSTEM", body: "The dispute was resolved in the provider's favour. The administrator will send the provider's payout manually." } });
      return createPayout(job.id, tx);
    });
  } else {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.dispute.updateMany({ where: { id: job.dispute.id, status: "OPEN" }, data: { status: "REFUNDED", resolvedAt: new Date() } });
      if (!claimed.count) throw new HttpError(409, "This dispute has already been resolved");
      const refunded = await tx.payment.updateMany({ where: { id: payment.id, status: "PAID" }, data: { status: "REFUNDED" } });
      if (!refunded.count) throw new HttpError(409, "This payment is no longer available to refund");
      const cancelled = await tx.job.updateMany({ where: { id: job.id, status: "DISPUTED" }, data: { status: "CANCELLED" } });
      if (!cancelled.count) throw new HttpError(409, "This job is no longer disputed");
      await tx.message.create({ data: { jobId: job.id, kind: "SYSTEM", body: "The dispute was resolved in the customer's favour. The administrator will send the refund manually." } });
    });
  }
  await audit(req.user.id, `dispute.${decision}`, { jobId: job.id });
  emitJob(job.id);
  res.json({ ok: true });
}));

r.post("/payments/:id/confirm", ah(async (req, res) => {
  const pay = await prisma.payment.findUnique({ where: { id: req.params.id }, include: { agreement: { include: { job: true } } } });
  if (!pay) throw new HttpError(404, "Payment not found");
  if (pay.status !== "AWAITING_CONFIRMATION") throw new HttpError(409, "Payment is not awaiting confirmation");
  const jobId = pay.agreement.jobId;
  await prisma.$transaction(async (tx) => {
    const started = await tx.job.updateMany({ where: { id: jobId, status: "AGREED" }, data: { status: "IN_PROGRESS" } });
    if (!started.count) throw new HttpError(409, "This job is no longer waiting for payment");
    const changed = await tx.payment.updateMany({ where: { id: pay.id, status: "AWAITING_CONFIRMATION" }, data: { status: "PAID", paidAt: new Date() } });
    if (!changed.count) throw new HttpError(409, "Payment was already confirmed");
    await tx.message.create({ data: { jobId, kind: "SYSTEM", body: "The customer's QR payment was confirmed. The provider can start work." } });
  });
  await audit(req.user.id, "payment.confirmed_manually", { paymentId: pay.id });
  emitJob(jobId);
  res.json({ ok: true });
}));

r.post("/payouts/:id/mark-paid", ah(async (req, res) => {
  const payout = await prisma.payout.findUnique({ where: { id: req.params.id }, include: { payment: { include: { agreement: true } } } });
  if (!payout) throw new HttpError(404, "Payout not found");
  if (payout.status === "PAID") return res.json(payout);
  const changed = await prisma.payout.updateMany({ where: { id: payout.id, status: { not: "PAID" } }, data: { status: "PAID", paidAt: new Date(), failureReason: null } });
  const updated = await prisma.payout.findUnique({ where: { id: payout.id } });
  if (!changed.count && updated?.status !== "PAID") throw new HttpError(409, "This payout could not be marked as paid");
  if (!changed.count) return res.json(updated);
  await audit(req.user.id, "payout.marked_paid_manually", { payoutId: payout.id });
  emitJob(payout.payment.agreement.jobId);
  res.json(updated);
}));

r.patch("/providers/:userId/verification/revoke", ah(async (req, res) => {
  const { reason } = parse(z.object({ reason: z.string().trim().min(5).max(500) }), req.body);
  const profile = await prisma.providerProfile.findUnique({ where: { userId: req.params.userId }, select: { verificationStatus: true } });
  if (!profile) throw new HttpError(404, "Provider not found");
  if (profile.verificationStatus !== "VERIFIED") throw new HttpError(409, "Only a verified provider can be revoked");
  const decidedAt = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.providerProfile.update({ where: { userId: req.params.userId }, data: { verificationStatus: "NEEDS_CHANGES", verifiedAt: null, verificationNote: reason } });
    const approved = await tx.verificationRequest.findFirst({ where: { providerId: req.params.userId, status: "APPROVED" }, orderBy: { createdAt: "desc" }, select: { id: true } });
    if (approved) await tx.verificationRequest.update({ where: { id: approved.id }, data: { status: "REVOKED", reviewerId: req.user.id, decidedAt, rejectionReason: reason, bankDetailsEncrypted: null } });
  });
  await audit(req.user.id, "provider.verification.revoked", { providerId: req.params.userId, reason, decidedAt: decidedAt.toISOString() });
  res.json({ ok: true });
}));

export default r;
