import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { ah, HttpError, parse } from "../lib/http.js";
import { auth, role } from "../lib/auth.js";
import { audit } from "../lib/audit.js";
import { emitJob } from "../realtime.js";
import * as rz from "../services/razorpay.js";

const r = Router();

// Idempotent: safe to call from both the browser callback and the webhook.
export async function markPaid(orderId, paymentId) {
  const pay = await prisma.payment.findUnique({ where: { razorpayOrderId: orderId }, include: { agreement: true } });
  if (!pay || pay.status === "PAID") return;
  const jobId = pay.agreement.jobId;
  await prisma.$transaction(async (tx) => {
    const n = await tx.payment.updateMany({ where: { id: pay.id, status: { in: ["CREATED", "FAILED"] } }, data: { status: "PAID", razorpayPaymentId: paymentId, paidAt: new Date() } });
    if (!n.count) return;
    await tx.job.updateMany({ where: { id: jobId, status: "AGREED" }, data: { status: "IN_PROGRESS" } });
    await tx.message.create({ data: { jobId, kind: "SYSTEM", body: "Payment received. The provider can start work." } });
  });
  emitJob(jobId);
}

// Step 1: create (or reuse) the Razorpay order for an agreed job.
r.post("/jobs/:id/order", auth, role("CUSTOMER"), ah(async (req, res) => {
  const job = await prisma.job.findUnique({ where: { id: req.params.id }, include: { agreement: { include: { payment: true } } } });
  if (!job || job.customerId !== req.user.id) throw new HttpError(404, "Job not found");
  const ag = job.agreement;
  if (!ag || job.status !== "AGREED") throw new HttpError(409, "There is nothing to pay for yet");
  const providerProfile = await prisma.providerProfile.findUnique({ where: { userId: job.providerId }, select: { verificationStatus: true, razorpayAccountId: true } });
  if (providerProfile?.verificationStatus !== "VERIFIED") throw new HttpError(409, "Provider verification must be complete before payment");
  if (!providerProfile.razorpayAccountId) throw new HttpError(409, "Provider payout onboarding must be complete before payment");
  let pay = ag.payment;
  if (!pay) {
    const order = await rz.createOrder({ amount: ag.amount, receipt: ag.id.slice(0, 40), notes: { jobId: job.id } });
    pay = await prisma.payment.create({ data: { agreementId: ag.id, amount: ag.amount, razorpayOrderId: order.id } });
  }
  res.json({ orderId: pay.razorpayOrderId, amount: pay.amount, currency: "INR", keyId: rz.publicKey(), mock: rz.mock });
}));

// Step 2: the browser reports success. Never trust it without checking the signature.
r.post("/verify", auth, role("CUSTOMER"), ah(async (req, res) => {
  const d = parse(z.object({ razorpay_order_id: z.string(), razorpay_payment_id: z.string(), razorpay_signature: z.string() }), req.body);
  const pay = await prisma.payment.findUnique({ where: { razorpayOrderId: d.razorpay_order_id }, include: { agreement: { include: { job: true } } } });
  if (!pay || pay.agreement.job.customerId !== req.user.id) throw new HttpError(404, "Payment not found");
  const ok = rz.verifyPayment({ orderId: d.razorpay_order_id, paymentId: d.razorpay_payment_id, signature: d.razorpay_signature });
  if (!ok) throw new HttpError(400, "Payment could not be verified");
  await markPaid(d.razorpay_order_id, d.razorpay_payment_id);
  await audit(req.user.id, "payment.verified", { orderId: d.razorpay_order_id });
  res.json({ ok: true });
}));

// Step 3: the webhook is the source of truth. Mounted with a raw body in server.js.
export async function webhook(req, res) {
  const raw = req.body.toString("utf8");
  if (!rz.verifyWebhook(raw, req.headers["x-razorpay-signature"])) return res.status(400).end();
  const event = JSON.parse(raw);
  const eventId = req.headers["x-razorpay-event-id"];
  if (eventId) {
    try { await prisma.webhookEvent.create({ data: { id: String(eventId), type: event.event } }); }
    catch (e) { if (e.code === "P2002") return res.json({ ok: true, duplicate: true }); throw e; }
  }
  const p = event.payload || {};
  const pay = p.payment?.entity, transfer = p.transfer?.entity, refund = p.refund?.entity;
  switch (event.event) {
    case "payment.captured":
    case "order.paid":
      if (pay) await markPaid(pay.order_id, pay.id);
      break;
    case "payment.failed":
      if (pay) await prisma.payment.updateMany({ where: { razorpayOrderId: pay.order_id, status: "CREATED" }, data: { status: "FAILED" } });
      break;
    case "transfer.processed":
      if (transfer) await prisma.payout.updateMany({ where: { razorpayTransferId: transfer.id }, data: { status: "PAID", paidAt: new Date(), failureReason: null } });
      break;
    case "transfer.failed":
      if (transfer) await prisma.payout.updateMany({ where: { razorpayTransferId: transfer.id }, data: { status: "FAILED", failureReason: "Transfer failed at Razorpay" } });
      break;
    case "refund.processed":
      if (refund) await prisma.payment.updateMany({ where: { razorpayPaymentId: refund.payment_id }, data: { status: "REFUNDED" } });
      break;
  }
  res.json({ ok: true });
}

export default r;
