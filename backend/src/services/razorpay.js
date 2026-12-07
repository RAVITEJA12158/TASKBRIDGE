import Razorpay from "razorpay";
import crypto from "crypto";
import { config } from "../config.js";

const { rzp } = config;
export const mock = rzp.mock;
const client = mock ? null : new Razorpay({ key_id: rzp.keyId, key_secret: rzp.keySecret });

const hmac = (secret, data) => crypto.createHmac("sha256", secret).update(data).digest("hex");
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const rid = (p) => `${p}_mock_${crypto.randomBytes(6).toString("hex")}`;

export const publicKey = () => (mock ? "mock" : rzp.keyId);

export async function createOrder({ amount, receipt, notes }) {
  if (mock) return { id: rid("order") };
  return client.orders.create({ amount, currency: "INR", receipt, notes });
}

// Checkout returns order_id, payment_id and a signature. The signature is
// HMAC-SHA256 of "order_id|payment_id" using your key secret.
export function verifyPayment({ orderId, paymentId, signature }) {
  if (mock) return signature === "mock_signature";
  return safeEqual(hmac(rzp.keySecret, `${orderId}|${paymentId}`), signature || "");
}

// Webhooks are signed over the raw request body with the webhook secret.
export function verifyWebhook(rawBody, signature) {
  if (!rzp.webhookSecret) return false;
  return safeEqual(hmac(rzp.webhookSecret, rawBody), signature || "");
}

// Route: move the provider's share from a captured payment to their linked account.
export async function transferToLinkedAccount({ paymentId, accountId, amount, notes }) {
  if (mock) return { id: rid("trf") };
  const res = await client.payments.transfer(paymentId, { transfers: [{ account: accountId, amount, currency: "INR", notes }] });
  return res.items?.[0] || res;
}

export async function refundPayment({ paymentId, amount, reverseTransfers }) {
  if (mock) return { id: rid("rfnd") };
  return client.payments.refund(paymentId, { amount, speed: "normal", ...(reverseTransfers ? { reverse_all: 1 } : {}) });
}
