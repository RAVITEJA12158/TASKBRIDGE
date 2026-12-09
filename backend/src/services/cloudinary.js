import crypto from "crypto";
import { HttpError } from "../lib/http.js";
import { config } from "../config.js";

const ready = () => {
  const { cloudName, apiKey, apiSecret } = config.cloudinary;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new HttpError(503, "Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.");
  }
  return { cloudName, apiKey, apiSecret };
};

function sign(params, secret) {
  const canonical = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return crypto.createHash("sha1").update(canonical + secret).digest("hex");
}

async function cloudinaryRequest(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(45_000) });
  const contentType = response.headers.get("content-type") || "";
  if (!response.ok) {
    let message = "Cloudinary request failed";
    if (contentType.includes("application/json")) {
      const data = await response.json().catch(() => ({}));
      message = data.error?.message || message;
    }
    throw new HttpError(502, message);
  }
  return response;
}

export async function uploadAsset({ buffer, filename, mime, resourceType, type, publicId, overwrite = false, invalidate = false }) {
  const { cloudName, apiKey, apiSecret } = ready();
  const timestamp = Math.floor(Date.now() / 1000);
  const signed = { public_id: publicId, timestamp, type, ...(overwrite ? { overwrite: true } : {}), ...(invalidate ? { invalidate: true } : {}) };
  const form = new FormData();
  Object.entries(signed).forEach(([key, value]) => form.append(key, String(value)));
  form.append("api_key", apiKey);
  form.append("signature", sign(signed, apiSecret));
  form.append("file", new Blob([buffer], { type: mime }), filename);
  const response = await cloudinaryRequest(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`, { method: "POST", body: form });
  return response.json();
}

export function documentLocator(asset) {
  return `cloudinary:${asset.resource_type}:${asset.format || "bin"}:${asset.public_id}`;
}

export function parseDocumentLocator(locator) {
  const match = /^cloudinary:(image|raw|video):([a-z0-9]+):(.+)$/i.exec(locator || "");
  return match ? { resourceType: match[1], format: match[2], publicId: match[3] } : null;
}

export async function downloadAsset({ publicId, format, resourceType }) {
  const { cloudName, apiKey, apiSecret } = ready();
  const timestamp = Math.floor(Date.now() / 1000);
  const expiresAt = timestamp + 90;
  const signed = { expires_at: expiresAt, format, public_id: publicId, timestamp, type: "authenticated" };
  const query = new URLSearchParams({ ...Object.fromEntries(Object.entries(signed).map(([key, value]) => [key, String(value)])), api_key: apiKey, signature: sign(signed, apiSecret) });
  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/download?${query}`;
  const response = await cloudinaryRequest(url);
  return Buffer.from(await response.arrayBuffer());
}

export async function deleteAsset({ publicId, resourceType }) {
  const { cloudName, apiKey, apiSecret } = ready();
  const timestamp = Math.floor(Date.now() / 1000);
  const signed = { public_id: publicId, timestamp, type: "authenticated", invalidate: true };
  const form = new FormData();
  Object.entries(signed).forEach(([key, value]) => form.append(key, String(value)));
  form.append("api_key", apiKey);
  form.append("signature", sign(signed, apiSecret));
  const response = await cloudinaryRequest(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/destroy`, { method: "POST", body: form });
  const result = await response.json();
  if (result.result !== "ok" && result.result !== "not found") throw new HttpError(502, "Cloudinary could not delete the verification document");
}
