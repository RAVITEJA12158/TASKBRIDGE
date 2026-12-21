import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "../db.js";
import { config } from "../config.js";
import { ah, HttpError, parse } from "../lib/http.js";
import { auth, role } from "../lib/auth.js";
import { audit } from "../lib/audit.js";
import { emitJob, emitUser } from "../realtime.js";
import { split } from "../services/money.js";
import { createPayout } from "../services/payouts.js";

const r = Router();
const ACTIVE = ["IN_PROGRESS", "SUBMITTED", "REVISION_REQUESTED"];
const CHATTABLE = ["NEGOTIATING", "AGREED", ...ACTIVE, "DISPUTED"];

// ---------- helpers ----------
const FULL = {
  customer: { select: { id: true, name: true } },
  provider: { select: { id: true, name: true, provider: { select: { negotiationEnabled: true } } } },
  messages: { orderBy: { createdAt: "asc" }, include: { sender: { select: { name: true } } } },
  offers: { orderBy: { createdAt: "asc" } },
  agreement: { include: { payment: { include: { payout: true } } } },
  deliverables: { orderBy: { createdAt: "asc" }, include: { files: { select: { id: true, name: true, mime: true, size: true } } } },
  dispute: true,
  review: true,
};

async function getJob(id, user, include) {
  const job = await prisma.job.findUnique({ where: { id }, include });
  const ok = job && (user.role === "ADMIN" || [job.customerId, job.providerId].includes(user.id));
  if (!ok) throw new HttpError(404, "Job not found");
  return job;
}
const sys = (tx, jobId, body) => tx.message.create({ data: { jobId, kind: "SYSTEM", body } });
const done = (res, jobId, extra = {}) => { emitJob(jobId); res.json({ ok: true, ...extra }); };

// ---------- file uploads ----------
const BLOCKED = /\.(exe|bat|cmd|com|scr|msi|sh|js|jar|vbs|ps1|php|dll|apk)$/i;
const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadDir,
    filename: (_q, f, cb) => cb(null, crypto.randomUUID() + path.extname(f.originalname).toLowerCase().slice(0, 10)),
  }),
  limits: { fileSize: 50 * 1024 * 1024, files: 10 },
  fileFilter: (_q, f, cb) => (BLOCKED.test(f.originalname) ? cb(new HttpError(400, "This file type is not allowed")) : cb(null, true)),
});

// Files are private to the job's participants. Browsers cannot send an
// Authorization header from <img> or <video>, so a ?token= query is accepted here.
r.get("/files/:fileId", (req, _s, next) => {
  if (req.query.token && !req.headers.authorization) req.headers.authorization = `Bearer ${req.query.token}`;
  next();
}, auth, ah(async (req, res) => {
  const f = await prisma.deliverableFile.findUnique({ where: { id: req.params.fileId }, include: { deliverable: { include: { job: true } } } });
  const j = f?.deliverable.job;
  if (!j || (req.user.role !== "ADMIN" && ![j.customerId, j.providerId].includes(req.user.id))) throw new HttpError(404, "File not found");
  const inline = req.query.download !== "1" && /^(image\/(png|jpe?g|gif|webp)|video\/|audio\/|application\/pdf)/.test(f.mime);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.type(f.mime);
  res.setHeader("Content-Disposition", `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.name)}`);
  res.sendFile(path.resolve(f.path));
}));

// ---------- jobs ----------
r.get("/", auth, ah(async (req, res) => {
  const where = req.user.role === "ADMIN" ? {} : req.user.role === "CUSTOMER" ? { customerId: req.user.id } : { providerId: req.user.id };
  res.json(await prisma.job.findMany({
    where, orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, status: true, updatedAt: true, customer: { select: { name: true } }, provider: { select: { name: true } }, agreement: { select: { amount: true } } },
  }));
}));

r.post("/", auth, role("CUSTOMER"), ah(async (req, res) => {
  const d = parse(z.object({ providerId: z.string(), message: z.string().trim().min(2).max(2000) }), req.body);
  const provider = await prisma.providerProfile.findUnique({ where: { userId: d.providerId }, select: { verificationStatus: true } });
  if (!provider) throw new HttpError(404, "Provider not found");
  if (provider.verificationStatus !== "VERIFIED") throw new HttpError(409, "This provider is not verified yet and cannot receive new requests");
  const job = await prisma.job.create({
    data: { title: d.message.slice(0, 60), customerId: req.user.id, providerId: d.providerId, messages: { create: { senderId: req.user.id, body: d.message } } },
    include: { messages: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, createdAt: true } } },
  });
  await audit(req.user.id, "job.created", { jobId: job.id });
  emitUser(job.providerId, "message:notification", {
    id: job.messages[0].id, type: "request", title: "New work request", jobId: job.id, jobTitle: job.title, senderName: req.user.name,
    preview: d.message.slice(0, 180), createdAt: job.messages[0].createdAt,
  });
  res.status(201).json({ id: job.id });
}));

r.get("/:id", auth, ah(async (req, res) => {
  const job = await getJob(req.params.id, req.user, FULL);
  if (req.user.role === "CUSTOMER" && job.agreement) {
    const { commissionRate, commissionAmount, providerAmount, ...customerAgreement } = job.agreement;
    if (customerAgreement.payment) {
      const { payout, ...customerPayment } = customerAgreement.payment;
      customerAgreement.payment = customerPayment;
    }
    return res.json({ ...job, agreement: customerAgreement });
  }
  res.json(job);
}));

r.post("/:id/messages", auth, role("CUSTOMER", "PROVIDER"), ah(async (req, res) => {
  const { body } = parse(z.object({ body: z.string().trim().min(1).max(2000) }), req.body);
  const job = await getJob(req.params.id, req.user);
  if (!CHATTABLE.includes(job.status)) throw new HttpError(409, "This conversation is closed");
  const message = await prisma.message.create({ data: { jobId: job.id, senderId: req.user.id, body } });
  done(res, job.id);
  const recipientId = req.user.id === job.customerId ? job.providerId : job.customerId;
  emitUser(recipientId, "message:notification", {
    id: message.id, type: "message", title: "New message", jobId: job.id, jobTitle: job.title, senderName: req.user.name,
    preview: body.slice(0, 180), createdAt: message.createdAt,
  });
}));

// ---------- offers and agreement ----------
r.post("/:id/offers", auth, role("CUSTOMER", "PROVIDER"), ah(async (req, res) => {
  const d = parse(z.object({ amount: z.number().int().min(100).max(100000000), deadline: z.coerce.date(), revisions: z.number().int().min(0).max(10) }), req.body);
  if (d.deadline.getTime() < Date.now() - 86400000) throw new HttpError(400, "Deadline must be in the future");
  const job = await getJob(req.params.id, req.user);
  if (job.status !== "NEGOTIATING") throw new HttpError(409, "Offers can only be sent while negotiating");
  if (req.user.id === job.customerId) {
    const provider = await prisma.providerProfile.findUnique({ where: { userId: job.providerId }, select: { negotiationEnabled: true } });
    if (!provider?.negotiationEnabled) throw new HttpError(403, "This provider has set a fixed price. You can still discuss the project in chat or accept the provider's offer.");
  }
  const offer = await prisma.$transaction(async (tx) => {
    // Serialize offer creation with acceptance so a request cannot leave a new
    // pending offer behind after another offer has already been accepted.
    const open = await tx.job.updateMany({ where: { id: job.id, status: "NEGOTIATING" }, data: { updatedAt: new Date() } });
    if (!open.count) throw new HttpError(409, "Offers can only be sent while negotiating");
    await tx.offer.updateMany({ where: { jobId: job.id, status: "PENDING" }, data: { status: "COUNTERED" } });
    return tx.offer.create({ data: { ...d, jobId: job.id, senderId: req.user.id } });
  });
  const recipientId = req.user.id === job.customerId ? job.providerId : job.customerId;
  const price = (d.amount / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  emitUser(recipientId, "message:notification", {
    id: offer.id, type: "offer", title: "New offer", jobId: job.id, jobTitle: job.title, senderName: req.user.name,
    preview: `${req.user.name} sent an offer for ₹${price}.`, createdAt: offer.createdAt,
  });
  done(res, job.id);
}));

// Accepting an offer from the other side is what makes both parties agree.
r.post("/offers/:offerId/respond", auth, role("CUSTOMER", "PROVIDER"), ah(async (req, res) => {
  const { action } = parse(z.object({ action: z.enum(["accept", "reject"]) }), req.body);
  const offer = await prisma.offer.findUnique({ where: { id: req.params.offerId } });
  if (!offer) throw new HttpError(404, "Offer not found");
  const job = await getJob(offer.jobId, req.user);
  if (offer.senderId === req.user.id) throw new HttpError(403, "You cannot respond to your own offer");
  if (offer.status !== "PENDING" || job.status !== "NEGOTIATING") throw new HttpError(409, "This offer is no longer open");

  if (action === "reject") {
    const changed = await prisma.offer.updateMany({ where: { id: offer.id, status: "PENDING" }, data: { status: "REJECTED" } });
    if (!changed.count) throw new HttpError(409, "This offer is no longer open");
    emitUser(offer.senderId, "message:notification", {
      id: offer.id, type: "offer-response", title: "Offer declined", jobId: job.id, jobTitle: job.title, senderName: req.user.name,
      preview: `${req.user.name} declined your offer.`, createdAt: new Date(),
    });
    return done(res, job.id);
  }
  await prisma.$transaction(async (tx) => {
    const claimedJob = await tx.job.updateMany({ where: { id: job.id, status: "NEGOTIATING" }, data: { status: "AGREED" } });
    if (!claimedJob.count) throw new HttpError(409, "This job is no longer open for offers");
    const claimed = await tx.offer.updateMany({ where: { id: offer.id, status: "PENDING" }, data: { status: "ACCEPTED" } });
    if (!claimed.count) throw new HttpError(409, "This offer is no longer open");
    const setting = await tx.platformSetting.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
    const { commission, provider } = split(offer.amount, setting.commissionRate);
    const now = new Date();
    const senderIsCustomer = offer.senderId === job.customerId;
    await tx.agreement.create({ data: {
      jobId: job.id, offerId: offer.id, amount: offer.amount, commissionRate: setting.commissionRate, commissionAmount: commission, providerAmount: provider,
      deadline: offer.deadline, revisions: offer.revisions, revisionsLeft: offer.revisions,
      customerAcceptedAt: senderIsCustomer ? offer.createdAt : now, providerAcceptedAt: senderIsCustomer ? now : offer.createdAt,
    } });
    await sys(tx, job.id, "Both sides accepted the offer. The customer can now pay to start the work.");
  });
  await audit(req.user.id, "agreement.created", { jobId: job.id, offerId: offer.id });
  emitUser(offer.senderId, "message:notification", {
    id: offer.id, type: "offer-response", title: "Offer accepted", jobId: job.id, jobTitle: job.title, senderName: req.user.name,
    preview: `${req.user.name} accepted your offer. The customer can now pay to start the work.`, createdAt: new Date(),
  });
  done(res, job.id);
}));

r.post("/:id/cancel", auth, role("CUSTOMER"), ah(async (req, res) => {
  const job = await getJob(req.params.id, req.user);
  const n = await prisma.job.updateMany({ where: { id: job.id, customerId: req.user.id, status: "NEGOTIATING" }, data: { status: "CANCELLED" } });
  if (!n.count) throw new HttpError(409, "Only conversations that are still being negotiated can be cancelled");
  done(res, job.id);
}));

// ---------- delivery ----------
r.post("/:id/deliverables", auth, role("PROVIDER"), upload.array("files", 10), async (req, res, next) => {
  const cleanup = () => (req.files || []).forEach((f) => fs.unlink(f.path, () => {}));
  try {
    const d = parse(z.object({
      link: z.string().trim().url().refine((u) => /^https?:/i.test(u)).optional().or(z.literal("").transform(() => undefined)),
      note: z.string().trim().max(2000).default(""),
    }), req.body);
    if (!d.link && !req.files?.length) throw new HttpError(400, "Add a link or upload at least one file");
    const job = await getJob(req.params.id, req.user);
    if (job.providerId !== req.user.id) throw new HttpError(403, "Only the assigned provider can submit work");
    await prisma.$transaction(async (tx) => {
      const n = await tx.job.updateMany({ where: { id: job.id, status: { in: ["IN_PROGRESS", "REVISION_REQUESTED"] } }, data: { status: "SUBMITTED" } });
      if (!n.count) throw new HttpError(409, "Work can only be submitted after payment, while the job is in progress");
      await tx.deliverable.create({ data: { jobId: job.id, link: d.link, note: d.note, files: { create: (req.files || []).map((f) => ({ name: f.originalname, mime: f.mimetype, size: f.size, path: f.path })) } } });
      await sys(tx, job.id, "The provider submitted work for review.");
    });
    done(res, job.id);
  } catch (e) { cleanup(); next(e); }
});

r.post("/:id/approve", auth, role("CUSTOMER"), ah(async (req, res) => {
  const job = await getJob(req.params.id, req.user);
  if (job.customerId !== req.user.id) throw new HttpError(403, "Only the customer can approve the work");
  await prisma.$transaction(async (tx) => {
    const n = await tx.job.updateMany({ where: { id: job.id, status: "SUBMITTED" }, data: { status: "COMPLETED" } });
    if (!n.count) throw new HttpError(409, "There is no submitted work to approve");
    await tx.providerProfile.update({ where: { userId: job.providerId }, data: { jobsDone: { increment: 1 } } });
    await sys(tx, job.id, "The customer approved the work. The administrator will send the provider's payout manually.");
    return createPayout(job.id, tx);
  });
  await audit(req.user.id, "job.approved", { jobId: job.id });
  done(res, job.id);
}));

r.post("/:id/revision", auth, role("CUSTOMER"), ah(async (req, res) => {
  const job = await getJob(req.params.id, req.user);
  if (job.customerId !== req.user.id) throw new HttpError(403, "Only the customer can request a revision");
  await prisma.$transaction(async (tx) => {
    const ag = await tx.agreement.findUnique({ where: { jobId: job.id } });
    if (!ag || ag.revisionsLeft < 1) throw new HttpError(409, "No revisions are left in this agreement");
    const n = await tx.job.updateMany({ where: { id: job.id, status: "SUBMITTED" }, data: { status: "REVISION_REQUESTED" } });
    if (!n.count) throw new HttpError(409, "There is no submitted work to review");
    await tx.agreement.update({ where: { id: ag.id }, data: { revisionsLeft: { decrement: 1 } } });
    await sys(tx, job.id, "The customer requested a revision.");
  });
  done(res, job.id);
}));

// ---------- disputes and reviews ----------
r.post("/:id/dispute", auth, role("CUSTOMER", "PROVIDER"), ah(async (req, res) => {
  const { reason } = parse(z.object({ reason: z.string().trim().min(5).max(1500) }), req.body);
  const job = await getJob(req.params.id, req.user);
  await prisma.$transaction(async (tx) => {
    const n = await tx.job.updateMany({ where: { id: job.id, status: { in: ACTIVE } }, data: { status: "DISPUTED" } });
    if (!n.count) throw new HttpError(409, "A dispute can only be raised on a paid job that is still open");
    await tx.dispute.create({ data: { jobId: job.id, raisedById: req.user.id, reason } });
    await sys(tx, job.id, "A dispute was raised. An admin will review this job.");
  });
  await audit(req.user.id, "dispute.raised", { jobId: job.id });
  done(res, job.id);
}));

r.post("/:id/review", auth, role("CUSTOMER"), ah(async (req, res) => {
  const d = parse(z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).default("") }), req.body);
  const job = await getJob(req.params.id, req.user);
  if (job.customerId !== req.user.id || job.status !== "COMPLETED") throw new HttpError(409, "You can review a job once it is completed");
  await prisma.$transaction(async (tx) => {
    await tx.review.create({ data: { jobId: job.id, providerId: job.providerId, reviewerId: req.user.id, ...d } });
    const p = await tx.providerProfile.update({ where: { userId: job.providerId }, data: { ratingCount: { increment: 1 } } });
    const previousCount = p.ratingCount - 1;
    const ratingAvg = Math.round(((p.ratingAvg * previousCount + d.rating) / p.ratingCount) * 10) / 10;
    await tx.providerProfile.update({ where: { userId: job.providerId }, data: { ratingAvg } });
  });
  done(res, job.id);
}));

export default r;
