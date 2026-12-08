import { prisma } from "../db.js";
import * as rz from "./razorpay.js";

// Creates the payout row once a job is approved (or a dispute is released).
export async function createPayout(jobId, tx = prisma) {
  const ag = await tx.agreement.findUnique({ where: { jobId }, include: { payment: { include: { payout: true } }, job: true } });
  if (!ag?.payment || ag.payment.status !== "PAID") throw new Error("There is no captured payment for this job");
  if (ag.payment.payout) return ag.payment.payout;
  return tx.payout.create({ data: { paymentId: ag.payment.id, providerId: ag.job.providerId, amount: ag.providerAmount, commission: ag.commissionAmount } });
}

// Sends the provider's share through Razorpay Route. The final PAID status
// normally arrives later through the transfer.processed webhook.
export async function sendPayout(payoutId) {
  const p = await prisma.payout.findUnique({ where: { id: payoutId }, include: { payment: true } });
  if (!p || !["PENDING", "FAILED"].includes(p.status)) return p;

  const profile = await prisma.providerProfile.findUnique({ where: { userId: p.providerId } });
  if (profile?.verificationStatus !== "VERIFIED") {
    return prisma.payout.update({ where: { id: p.id }, data: { status: "PENDING", failureReason: "Provider verification is required before payout" } });
  }
  if (!profile?.razorpayAccountId) {
    return prisma.payout.update({ where: { id: p.id }, data: { status: "PENDING", failureReason: "Provider has no Razorpay linked account yet" } });
  }
  try {
    const t = await rz.transferToLinkedAccount({ paymentId: p.payment.razorpayPaymentId, accountId: profile.razorpayAccountId, amount: p.amount, notes: { payoutId: p.id } });
    return prisma.payout.update({
      where: { id: p.id },
      data: { status: rz.mock ? "PAID" : "PROCESSING", razorpayTransferId: t.id, failureReason: null, paidAt: rz.mock ? new Date() : null },
    });
  } catch (e) {
    const reason = String(e?.error?.description || e.message).slice(0, 300);
    return prisma.payout.update({ where: { id: p.id }, data: { status: "FAILED", failureReason: reason } });
  }
}
