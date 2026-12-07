import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const parse = (schema, data) => schema.parse(data);

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) return res.status(400).json({ error: "Please check your input", details: err.flatten().fieldErrors });
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.code === "P2002") return res.status(409).json({ error: "This already exists" });
  if (err.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: "File is too large (50 MB max)" });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on our side" });
}
