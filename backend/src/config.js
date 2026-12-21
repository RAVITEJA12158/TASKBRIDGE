import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(backendDir, ".env") });

const need = (k) => {
  if (!process.env[k]) throw new Error(`Missing environment variable ${k}`);
  return process.env[k];
};

const jwtSecret = need("JWT_SECRET");
if (process.env.NODE_ENV === "production" && (jwtSecret.length < 32 || /replace-with|change-me|example|development/i.test(jwtSecret))) {
  throw new Error("In production, JWT_SECRET must be a private random value with at least 32 characters");
}

export const config = {
  port: Number(process.env.PORT) || 4000,
  clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  jwtSecret,
  uploadDir: path.resolve(backendDir, process.env.UPLOAD_DIR || "uploads"),
  bankDataKey: process.env.BANK_DATA_ENCRYPTION_KEY || "",
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
    apiKey: process.env.CLOUDINARY_API_KEY || "",
    apiSecret: process.env.CLOUDINARY_API_SECRET || "",
  },
  paymentQrImageUrl: process.env.PAYMENT_QR_IMAGE_URL || "",
  paymentUpiId: process.env.PAYMENT_UPI_ID || "",
};
