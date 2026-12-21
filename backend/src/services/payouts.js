import { prisma } from "../db.js";

// Creates the payout row once a job is approved (or a dispute is released).
export async function createPayout(jobId, tx = prisma) {
  const ag = await tx.agreement.findUnique({ where: { jobId }, include: { payment: { include: { payout: true } }, job: true } });
  if (!ag?.payment || ag.payment.status !== "PAID") throw new Error("There is no captured payment for this job");
  if (ag.payment.payout) return ag.payment.payout;
  return tx.payout.create({ data: { paymentId: ag.payment.id, providerId: ag.job.providerId, amount: ag.providerAmount, commission: ag.commissionAmount } });
}
