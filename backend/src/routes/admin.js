import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../db.js";
import { ah, HttpError, parse } from "../lib/http.js";
import { auth, role } from "../lib/auth.js";
import { audit } from "../lib/audit.js";
import { emitJob } from "../realtime.js";
import { createPayout, sendPayout } from "../services/payouts.js";
import { refundPayment } from "../services/razorpay.js";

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
    const payout = await prisma.$transaction(async (tx) => {
      await tx.dispute.update({ where: { id: job.dispute.id }, data: { status: "RELEASED", resolvedAt: new Date() } });
      await tx.job.update({ where: { id: job.id }, data: { status: "COMPLETED" } });
      await tx.providerProfile.update({ where: { userId: job.providerId }, data: { jobsDone: { increment: 1 } } });
      await tx.message.create({ data: { jobId: job.id, kind: "SYSTEM", body: "The dispute was resolved in the provider's favour. Payout has started." } });
      return createPayout(job.id, tx);
    });
    await sendPayout(payout.id);
  } else {
    const transferred = ["PROCESSING", "PAID"].includes(payment.payout?.status);
    await refundPayment({ paymentId: payment.razorpayPaymentId, amount: payment.amount, reverseTransfers: transferred });
    await prisma.$transaction([
      prisma.payment.update({ where: { id: payment.id }, data: { status: "REFUNDED" } }),
      prisma.dispute.update({ where: { id: job.dispute.id }, data: { status: "REFUNDED", resolvedAt: new Date() } }),
      prisma.job.update({ where: { id: job.id }, data: { status: "CANCELLED" } }),
      prisma.message.create({ data: { jobId: job.id, kind: "SYSTEM", body: "The dispute was resolved in the customer's favour. The payment is being refunded." } }),
    ]);
  }
  await audit(req.user.id, `dispute.${decision}`, { jobId: job.id });
  emitJob(job.id);
  res.json({ ok: true });
}));

r.post("/payouts/:id/retry", ah(async (req, res) => {
  const p = await sendPayout(req.params.id);
  if (!p) throw new HttpError(404, "Payout not found");
  res.json(p);
}));

// Providers must be onboarded as Razorpay Route linked accounts (Dashboard or API).
// Paste the resulting acc_... id here so payouts can be sent.
r.get("/providers", ah(async (_req, res) => {
  res.json(await prisma.providerProfile.findMany({ select: { userId: true, razorpayAccountId: true, verificationStatus: true, user: { select: { name: true, email: true } } } }));
}));

r.patch("/providers/:userId/linked-account", ah(async (req, res) => {
  const { accountId } = parse(z.object({ accountId: z.string().trim().regex(/^acc_[A-Za-z0-9]+$/, "Expected an id like acc_ABC123") }), req.body);
  await prisma.providerProfile.update({ where: { userId: req.params.userId }, data: { razorpayAccountId: accountId } });
  await prisma.verificationRequest.updateMany({ where: { providerId: req.params.userId, status: "APPROVED" }, data: { bankDetailsEncrypted: null } });
  await audit(req.user.id, "provider.linked_account", { userId: req.params.userId });
  res.json({ ok: true });
}));

r.patch("/providers/:userId/verification/revoke", ah(async (req, res) => {
  const { reason } = parse(z.object({ reason: z.string().trim().min(5).max(500) }), req.body);
  const profile = await prisma.providerProfile.findUnique({ where: { userId: req.params.userId }, select: { verificationStatus: true } });
  if (!profile) throw new HttpError(404, "Provider not found");
  if (profile.verificationStatus !== "VERIFIED") throw new HttpError(409, "Only a verified provider can be revoked");
  const decidedAt = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.providerProfile.update({ where: { userId: req.params.userId }, data: { verificationStatus: "NEEDS_CHANGES", verifiedAt: null, verificationNote: reason, razorpayAccountId: null } });
    const approved = await tx.verificationRequest.findFirst({ where: { providerId: req.params.userId, status: "APPROVED" }, orderBy: { createdAt: "desc" }, select: { id: true } });
    if (approved) await tx.verificationRequest.update({ where: { id: approved.id }, data: { status: "REVOKED", reviewerId: req.user.id, decidedAt, rejectionReason: reason, bankDetailsEncrypted: null } });
  });
  await audit(req.user.id, "provider.verification.revoked", { providerId: req.params.userId, reason, decidedAt: decidedAt.toISOString() });
  res.json({ ok: true });
}));

export default r;
