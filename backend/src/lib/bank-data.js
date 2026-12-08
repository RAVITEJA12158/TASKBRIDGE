import crypto from "crypto";
import { config } from "../config.js";
import { HttpError } from "./http.js";

function key() {
  if (!config.bankDataKey) throw new HttpError(503, "Payout detail encryption is not configured. Ask the administrator to set BANK_DATA_ENCRYPTION_KEY.");
  const raw = Buffer.from(config.bankDataKey, "base64");
  if (raw.length !== 32) throw new HttpError(503, "BANK_DATA_ENCRYPTION_KEY must be a base64 encoded 32-byte key.");
  return raw;
}

export function encryptBankData(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${ciphertext.toString("base64")}`;
}

export function decryptBankData(value) {
  const [version, iv, tag, ciphertext] = String(value || "").split(":");
  if (version !== "v1" || !iv || !tag || !ciphertext) throw new Error("Stored payout details cannot be decrypted");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64")), decipher.final()]).toString("utf8"));
}
