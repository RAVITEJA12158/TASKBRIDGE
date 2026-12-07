import { Router } from "express";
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

r.put("/settings", ah(async (req, res) => {
  const { commissionRate } = parse(z.object({ commissionRate: z.number().int().min(20).max(30) }), req.body);
  const s = await prisma.platformSetting.upsert({ where: { id: 1 }, update: { commissionRate }, create: { id: 1, commissionRate } });
  await audit(req.user.id, "settings.commission", { commissionRate });
  res.json(s);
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

r.get("/verification-requests", ah(async (_req, res) => {
  res.json(await prisma.providerProfile.findMany({
    where: { verificationStatus: { in: ["PENDING", "NEEDS_CHANGES"] } },
    orderBy: { verificationRequestedAt: "asc" },
    select: {
      userId: true, headline: true, location: true, about: true, skills: true, jobsDone: true,
      ratingAvg: true, ratingCount: true, verificationStatus: true, verificationRequestedAt: true, verificationNote: true,
      works: { select: { id: true, title: true, description: true, link: true } },
      user: { select: { name: true, email: true, createdAt: true } },
    },
  }));
}));

r.patch("/verification/:userId", ah(async (req, res) => {
  const { status, note = "" } = parse(z.object({
    status: z.enum(["VERIFIED", "NEEDS_CHANGES"]),
    note: z.string().trim().max(500).default(""),
  }).refine((d) => d.status !== "NEEDS_CHANGES" || d.note.length >= 5, { message: "Add a short note explaining what the provider should update" }), req.body);
  const profile = await prisma.providerProfile.findUnique({ where: { userId: req.params.userId }, select: { verificationStatus: true } });
  if (!profile) throw new HttpError(404, "Provider not found");
  if (!["PENDING", "NEEDS_CHANGES"].includes(profile.verificationStatus)) throw new HttpError(409, "This provider has no review waiting for a decision");
  const updated = await prisma.providerProfile.update({
    where: { userId: req.params.userId },
    data: {
      verificationStatus: status,
      verificationNote: status === "NEEDS_CHANGES" ? note : "",
      verifiedAt: status === "VERIFIED" ? new Date() : null,
    },
    select: { userId: true, verificationStatus: true, verifiedAt: true },
  });
  const meta = status === "NEEDS_CHANGES" ? { userId: req.params.userId, note } : { userId: req.params.userId };
  await audit(req.user.id, `provider.verification.${status.toLowerCase()}`, meta);
  res.json(updated);
}));

r.patch("/providers/:userId/linked-account", ah(async (req, res) => {
  const { accountId } = parse(z.object({ accountId: z.string().trim().regex(/^acc_[A-Za-z0-9]+$/, "Expected an id like acc_ABC123") }), req.body);
  await prisma.providerProfile.update({ where: { userId: req.params.userId }, data: { razorpayAccountId: accountId } });
  await audit(req.user.id, "provider.linked_account", { userId: req.params.userId });
  res.json({ ok: true });
}));

export default r;
