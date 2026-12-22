import express from "express";
import http from "http";
import fs from "fs";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { config } from "./config.js";
import { errorHandler } from "./lib/http.js";
import { initRealtime } from "./realtime.js";
import { prisma } from "./db.js";
import authRoutes from "./routes/auth.js";
import providerRoutes from "./routes/providers.js";
import jobRoutes from "./routes/jobs.js";
import paymentRoutes from "./routes/payments.js";
import adminRoutes from "./routes/admin.js";
import verificationRoutes from "./routes/verification.js";

fs.mkdirSync(config.uploadDir, { recursive: true });

const app = express();
const server = http.createServer(app);
initRealtime(server);

app.set("trust proxy", 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({
  origin(origin, callback) {
    // Requests without an Origin header (for example, health checks) are valid.
    callback(null, !origin || config.clientOrigins.includes(origin));
  },
}));

app.use(express.json({ limit: "100kb" }));
app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/ready", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false, error: "Database unavailable" });
  }
});
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 60 }), authRoutes);
app.use("/api/providers", providerRoutes);
app.use("/api/verification", verificationRoutes);
app.use("/api/jobs", jobRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/admin", adminRoutes);
app.use((_req, res) => res.status(404).json({ error: "Not found" }));
app.use(errorHandler);

server.listen(config.port, () => console.log(`API listening on :${config.port} (manual QR payments)`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    server.close(() => prisma.$disconnect().finally(() => process.exit(0)));
  });
}
