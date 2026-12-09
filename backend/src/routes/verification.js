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
import { encryptBankData, decryptBankData } from "../lib/bank-data.js";
import { deleteAsset, documentLocator, downloadAsset, parseDocumentLocator, uploadAsset } from "../services/cloudinary.js";

const r = Router();
const privateDir = path.resolve(config.uploadDir, "verification");
fs.mkdirSync(privateDir, { recursive: true });
const ALLOWED = new Map([[".pdf", "application/pdf"], [".png", "image/png"], [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"]]);
const upload = multer({
  storage: multer.diskStorage({ destination: privateDir, filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`) }),
  limits: { fileSize: 8 * 1024 * 1024, files: 3 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED.get(ext) !== file.mimetype) return cb(new HttpError(400, "Upload an ID scan as PDF, PNG or JPEG"));
    cb(null, true);
  },
});
const cleanTempFiles = (files = []) => files.forEach((f) => { try { fs.rmSync(f.path, { force: true }); } catch {} });
const receiveDocuments = (req, res, next) => upload.array("documents", 3)(req, res, (err) => {
  if (err) cleanTempFiles(req.files || []);
  if (err?.code === "LIMIT_FILE_SIZE") return next(new HttpError(413, "Each ID document must be 8 MB or smaller"));
  if (err?.code === "LIMIT_FILE_COUNT") return next(new HttpError(400, "Upload up to 3 ID documents"));
  if (err?.name === "MulterError") return next(new HttpError(400, "The ID document upload could not be read"));
  next(err);
});

function fileSignatureIsValid(file) {
  const head = Buffer.alloc(8);
  const fd = fs.openSync(file.path, "r");
  try {
    const n = fs.readSync(fd, head, 0, 8, 0);
    const b = head.subarray(0, n);
    if (file.mimetype === "application/pdf") return b.subarray(0, 5).toString() === "%PDF-";
    if (file.mimetype === "image/png") return b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (file.mimetype === "image/jpeg") return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    return false;
  } finally { fs.closeSync(fd); }
}

const submissionSchema = z.object({
  legalName: z.string().trim().min(2).max(100),
  phone: z.string().trim().regex(/^(?:\+91)?[6-9]\d{9}$/, "Enter a valid Indian mobile number"),
  idType: z.enum(["PAN", "PASSPORT", "DRIVING_LICENSE", "VOTER_ID"]),
  accountHolder: z.string().trim().min(2).max(100),
  accountNumber: z.string().trim().regex(/^\d{6,18}$/, "Enter a valid bank account number"),
  ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "Enter a valid IFSC code"),
  accountType: z.enum(["SAVINGS", "CURRENT"]),
  consent: z.literal("true", { errorMap: () => ({ message: "Please confirm identity verification consent" }) }),
  bankConsent: z.literal("true", { errorMap: () => ({ message: "Please consent to share payout details with Razorpay" }) }),
});

r.get("/me", auth, role("PROVIDER"), ah(async (req, res) => {
  const profile = await prisma.providerProfile.findUnique({ where: { userId: req.user.id }, select: { verificationStatus: true, verificationRequestedAt: true, verifiedAt: true, verificationNote: true, razorpayAccountId: true } });
  const latest = await prisma.verificationRequest.findFirst({
    where: { providerId: req.user.id }, orderBy: { createdAt: "desc" },
    select: { id: true, status: true, idType: true, createdAt: true, decidedAt: true, rejectionReason: true, consentAt: true },
  });
  const verificationStatus = latest?.status === "PENDING" ? "PENDING" : latest?.status === "APPROVED" ? "VERIFIED" : ["REJECTED", "REVOKED"].includes(latest?.status) ? "NEEDS_CHANGES" : "NOT_REQUESTED";
  res.json({ ...profile, verificationStatus, verificationNote: latest?.rejectionReason || "", payoutReady: Boolean(profile?.razorpayAccountId), request: latest });
}));

r.post("/me", auth, role("PROVIDER"), receiveDocuments, ah(async (req, res) => {
  const files = req.files || [];
  const uploadedAssets = [];
  let requestCommitted = false;
  try {
    const d = parse(submissionSchema, req.body);
    if (!files.length) throw new HttpError(400, "Upload at least one ID document");
    if (files.some((f) => !fileSignatureIsValid(f))) throw new HttpError(400, "One of the uploaded files is not a valid PDF, PNG or JPEG");
    const profile = await prisma.providerProfile.findUnique({ where: { userId: req.user.id }, select: { verificationStatus: true } });
    if (profile.verificationStatus === "VERIFIED") throw new HttpError(409, "Your provider account is already verified");
    const pending = await prisma.verificationRequest.findFirst({ where: { providerId: req.user.id, status: "PENDING" }, select: { id: true } });
    if (pending) throw new HttpError(409, "Your verification request is already under review");
    const bankDetailsEncrypted = encryptBankData({
      accountHolder: d.accountHolder,
      accountNumber: d.accountNumber,
      ifsc: d.ifsc,
      accountType: d.accountType,
    });
    for (const file of files) {
      const ext = path.extname(file.originalname).toLowerCase();
      const resourceType = ext === ".pdf" ? "raw" : "image";
      const asset = await uploadAsset({
        buffer: await fs.promises.readFile(file.path), filename: path.basename(file.originalname), mime: file.mimetype,
        resourceType, type: "authenticated", publicId: `taskbridge/verification/${req.user.id}/${crypto.randomUUID()}${resourceType === "raw" ? ext : ""}`,
      });
      uploadedAssets.push({ file, asset });
    }
    const request = await prisma.$transaction(async (tx) => {
      const claimed = await tx.providerProfile.updateMany({
        where: { userId: req.user.id, verificationStatus: { in: ["NOT_REQUESTED", "NEEDS_CHANGES"] } },
        data: { verificationStatus: "PENDING", verificationRequestedAt: new Date(), verifiedAt: null, verificationNote: "" },
      });
      if (!claimed.count) throw new HttpError(409, "Your verification status changed. Reload and try again.");
      const created = await tx.verificationRequest.create({
        data: {
          providerId: req.user.id, legalName: d.legalName, phone: d.phone, idType: d.idType,
          bankDetailsEncrypted, consentAt: new Date(), status: "PENDING",
          documents: { create: uploadedAssets.map(({ file, asset }) => ({ name: path.basename(file.originalname).slice(0, 120), mime: file.mimetype, size: file.size, path: documentLocator(asset) })) },
        },
        select: { id: true, status: true, createdAt: true },
      });
      return created;
    });
    requestCommitted = true;
    cleanTempFiles(files);
    await audit(req.user.id, "provider.verification.submitted", { requestId: request.id, idType: d.idType, documentCount: files.length });
    res.status(201).json(request);
  } catch (e) {
    if (!requestCommitted) await Promise.allSettled(uploadedAssets.map(({ asset }) => deleteAsset({ publicId: asset.public_id, resourceType: asset.resource_type })));
    cleanTempFiles(files);
    throw e;
  }
}));

r.get("/requests", auth, role("ADMIN", "REVIEWER"), ah(async (req, res) => {
  const where = req.user.role === "ADMIN" ? {
    OR: [
      { status: "PENDING" },
      { status: "APPROVED", bankDetailsEncrypted: { not: null }, provider: { is: { razorpayAccountId: null } } },
    ],
  } : { status: "PENDING" };
  res.json(await prisma.verificationRequest.findMany({
    where, orderBy: { createdAt: "asc" },
    select: {
      id: true, providerId: true, legalName: true, phone: true, idType: true, status: true, createdAt: true,
      documents: { where: { deletedAt: null }, select: { id: true, name: true, mime: true, size: true } },
      provider: { select: { user: { select: { name: true, email: true } }, headline: true, skills: true, works: { select: { id: true, title: true } } } },
    },
  }));
}));

r.get("/documents/:documentId", auth, role("ADMIN", "REVIEWER"), ah(async (req, res) => {
  const doc = await prisma.verificationDocument.findUnique({ where: { id: req.params.documentId }, include: { request: true } });
  const cloudAsset = parseDocumentLocator(doc?.path);
  if (!doc || doc.deletedAt || doc.request.status !== "PENDING" || !doc.path || (!cloudAsset && !fs.existsSync(doc.path))) throw new HttpError(404, "Verification document not found");
  await audit(req.user.id, "provider.verification.document_viewed", { requestId: doc.requestId, documentId: doc.id });
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", doc.mime);
  res.setHeader("Content-Disposition", `attachment; filename="${path.basename(doc.name).replace(/[\"\\\r\n]/g, "_")}"`);
  if (cloudAsset) {
    const buffer = await downloadAsset(cloudAsset);
    return res.send(buffer);
  }
  res.sendFile(doc.path);
}));

r.patch("/requests/:requestId/decision", auth, role("ADMIN", "REVIEWER"), ah(async (req, res) => {
  const d = parse(z.object({ decision: z.enum(["APPROVED", "REJECTED"]), reason: z.string().trim().max(500).default("") })
    .refine((v) => v.decision !== "REJECTED" || v.reason.length >= 5, { message: "Give the provider a short reason" }), req.body);
  const request = await prisma.verificationRequest.findUnique({ where: { id: req.params.requestId }, include: { documents: true } });
  if (!request || request.status !== "PENDING") throw new HttpError(409, "This verification request is no longer pending");
  const decidedAt = new Date();
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.verificationRequest.updateMany({
      where: { id: request.id, status: "PENDING" }, data: {
        status: d.decision, reviewerId: req.user.id, decidedAt,
        rejectionReason: d.decision === "REJECTED" ? d.reason : null,
        legalName: null, phone: null, idType: null,
        bankDetailsEncrypted: d.decision === "REJECTED" ? null : request.bankDetailsEncrypted,
      },
    });
    if (!claimed.count) throw new HttpError(409, "Another reviewer has already decided this request");
    await tx.providerProfile.update({
      where: { userId: request.providerId },
      data: { verificationStatus: d.decision === "APPROVED" ? "VERIFIED" : "NEEDS_CHANGES", verifiedAt: d.decision === "APPROVED" ? decidedAt : null, verificationNote: d.decision === "REJECTED" ? d.reason : "" },
    });
  });
  const remoteAssets = request.documents.map((doc) => parseDocumentLocator(doc.path)).filter(Boolean);
  request.documents.filter((doc) => !parseDocumentLocator(doc.path)).forEach((doc) => cleanTempFiles([{ path: doc.path }]));
  const deletion = await Promise.allSettled(remoteAssets.map((asset) => deleteAsset(asset)));
  if (deletion.every((result) => result.status === "fulfilled")) {
    await prisma.verificationDocument.deleteMany({ where: { requestId: request.id } });
  } else {
    console.error(`Cloudinary cleanup is pending for verification request ${request.id}`);
  }
  await audit(req.user.id, `provider.verification.${d.decision.toLowerCase()}`, { requestId: request.id, providerId: request.providerId, decidedAt: decidedAt.toISOString() });
  res.json({ ok: true, status: d.decision, decidedAt });
}));

r.get("/admin/requests/:requestId/bank-details", auth, role("ADMIN"), ah(async (req, res) => {
  const request = await prisma.verificationRequest.findUnique({ where: { id: req.params.requestId }, select: { id: true, providerId: true, bankDetailsEncrypted: true, status: true } });
  if (request?.status !== "APPROVED" || !request.bankDetailsEncrypted) throw new HttpError(404, "Approved payout details not found");
  await audit(req.user.id, "provider.payout_details.viewed", { requestId: request.id, providerId: request.providerId });
  res.setHeader("Cache-Control", "private, no-store");
  res.json(decryptBankData(request.bankDetailsEncrypted));
}));

export default r;
