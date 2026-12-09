import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(backendDir, ".env") });

const need = (k) => {
  if (!process.env[k]) throw new Error(`Missing environment variable ${k}`);
  return process.env[k];
};

const mock = process.env.RAZORPAY_MOCK === "true";

export const config = {
  port: Number(process.env.PORT) || 4000,
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  jwtSecret: need("JWT_SECRET"),
  uploadDir: process.env.UPLOAD_DIR || "uploads",
  bankDataKey: process.env.BANK_DATA_ENCRYPTION_KEY || "",
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
    apiKey: process.env.CLOUDINARY_API_KEY || "",
    apiSecret: process.env.CLOUDINARY_API_SECRET || "",
  },
  rzp: {
    mock,
    keyId: process.env.RAZORPAY_KEY_ID || "",
    keySecret: process.env.RAZORPAY_KEY_SECRET || "",
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",
  },
};

if (mock && process.env.NODE_ENV === "production") throw new Error("RAZORPAY_MOCK must be false in production");
if (!mock && !(config.rzp.keyId && config.rzp.keySecret && config.rzp.webhookSecret)) {
  throw new Error("Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET, or RAZORPAY_MOCK=true");
}
