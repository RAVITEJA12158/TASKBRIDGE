import { Router } from "express";
import { randomUUID } from "node:crypto";
import { prisma } from "../db.js";
import { config } from "../config.js";
import { ah, HttpError } from "../lib/http.js";
import { auth, role } from "../lib/auth.js";
import { audit } from "../lib/audit.js";
import { emitJob } from "../realtime.js";

const r = Router();
const QR_VIEW_LIMIT = 10;

// Create a local payment record and show the platform owner's QR. The payment
// remains unconfirmed until an admin checks the bank/UPI statement.
r.post("/jobs/:id/order", auth, role("CUSTOMER"), ah(async (req, res) => {
  const job = await prisma.job.findUnique({ where: { id: req.params.id }, include: { agreement: { include: { payment: true } } } });
  if (!job || job.customerId !== req.user.id) throw new HttpError(404, "Job not found");
  const ag = job.agreement;
  if (!ag || job.status !== "AGREED") throw new HttpError(409, "There is nothing to pay for yet");
  if (!config.paymentQrImageUrl) throw new HttpError(503, "Payments are not configured yet. Contact the administrator.");
  const pay = await prisma.payment.upsert({
    where: { agreementId: ag.id },
    update: {},
    create: { agreementId: ag.id, amount: ag.amount, reference: `manual_${randomUUID()}` },
  });
  const shown = await prisma.payment.updateMany({
    where: { id: pay.id, status: "CREATED", qrShownCount: { lt: QR_VIEW_LIMIT } },
    data: { qrShownCount: { increment: 1 } },
  });
  if (!shown.count) {
    const latest = await prisma.payment.findUnique({ where: { id: pay.id }, select: { status: true, qrShownCount: true } });
    if (latest?.qrShownCount >= QR_VIEW_LIMIT) throw new HttpError(429, "You’ve reached the 10-view QR limit for this task. Contact TaskBridge for help continuing your payment.");
    throw new HttpError(409, "This payment has already been reported and is awaiting confirmation.");
  }
  res.json({ paymentId: pay.id, amount: pay.amount, currency: "INR", qrImageUrl: config.paymentQrImageUrl, upiId: config.paymentUpiId, status: pay.status });
}));

r.post("/:paymentId/mark-sent", auth, role("CUSTOMER"), ah(async (req, res) => {
  const pay = await prisma.payment.findUnique({ where: { id: req.params.paymentId }, include: { agreement: { include: { job: true } } } });
  if (!pay || pay.agreement.job.customerId !== req.user.id) throw new HttpError(404, "Payment not found");
  if (pay.status !== "CREATED") throw new HttpError(409, "This payment has already been submitted");
  const changed = await prisma.payment.updateMany({ where: { id: pay.id, status: "CREATED" }, data: { status: "AWAITING_CONFIRMATION" } });
  if (!changed.count) throw new HttpError(409, "This payment has already been submitted");
  await audit(req.user.id, "payment.reported", { paymentId: pay.id });
  res.json({ ok: true });
}));

export default r;
