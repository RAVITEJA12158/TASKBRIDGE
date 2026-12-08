import express from "express";
import http from "http";
import fs from "fs";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { config } from "./config.js";
import { errorHandler } from "./lib/http.js";
import { initRealtime } from "./realtime.js";
import authRoutes from "./routes/auth.js";
import providerRoutes from "./routes/providers.js";
import jobRoutes from "./routes/jobs.js";
import paymentRoutes, { webhook } from "./routes/payments.js";
import adminRoutes from "./routes/admin.js";
import verificationRoutes from "./routes/verification.js";

fs.mkdirSync(config.uploadDir, { recursive: true });

const app = express();
const server = http.createServer(app);
initRealtime(server);

app.set("trust proxy", 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({ origin: config.clientUrl }));

// The webhook needs the raw body to check Razorpay's signature, so it is mounted before express.json().
app.post("/api/webhooks/razorpay", express.raw({ type: "application/json" }), (req, res, next) => webhook(req, res).catch(next));

app.use(express.json({ limit: "100kb" }));
app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 60 }), authRoutes);
app.use("/api/providers", providerRoutes);
app.use("/api/verification", verificationRoutes);
app.use("/api/jobs", jobRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/admin", adminRoutes);
app.use((_req, res) => res.status(404).json({ error: "Not found" }));
app.use(errorHandler);

server.listen(config.port, () => console.log(`API listening on :${config.port} (Razorpay ${config.rzp.mock ? "MOCK mode" : "live"})`));
