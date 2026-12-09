import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { ah, HttpError, parse } from "../lib/http.js";
import { auth, role } from "../lib/auth.js";
import multer from "multer";
import crypto from "crypto";
import { uploadAsset } from "../services/cloudinary.js";

const r = Router();
const card = { userId: true, headline: true, location: true, about: true, skills: true, startingPrice: true, negotiationEnabled: true, ratingAvg: true, ratingCount: true, jobsDone: true, verificationStatus: true, user: { select: { name: true, photoUrl: true } } };
const photoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 }, fileFilter: (_req, file, cb) => {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) return cb(new HttpError(400, "Upload a profile photo as JPEG, PNG or WebP"));
  cb(null, true);
} });

r.get("/", ah(async (req, res) => {
  const q = String(req.query.q || "").trim();
  const where = q ? { OR: [
    { headline: { contains: q, mode: "insensitive" } },
    { about: { contains: q, mode: "insensitive" } },
    { skills: { has: q } },
    { user: { name: { contains: q, mode: "insensitive" } } },
  ] } : {};
  if (req.query.sort === "balanced") {
    const providers = await prisma.providerProfile.findMany({ where, select: card });
    const workloads = await prisma.job.groupBy({
      by: ["providerId"],
      where: { providerId: { in: providers.map((provider) => provider.userId) }, status: { notIn: ["COMPLETED", "CANCELLED"] } },
      _count: { _all: true },
    });
    const activeTasks = new Map(workloads.map((row) => [row.providerId, row._count._all]));
    return res.json(providers
      .map((provider) => ({ ...provider, activeTasks: activeTasks.get(provider.userId) || 0 }))
      .sort((a, b) => Number(b.verificationStatus === "VERIFIED") - Number(a.verificationStatus === "VERIFIED") || a.activeTasks - b.activeTasks || b.ratingAvg - a.ratingAvg));
  }
  const orderBy = req.query.sort === "price" ? { startingPrice: "asc" } : req.query.sort === "jobs" ? { jobsDone: "desc" } : { ratingAvg: "desc" };
  res.json(await prisma.providerProfile.findMany({ where, orderBy, select: card }));
}));

// "me" routes must come before "/:id"
const profileSchema = z.object({
  headline: z.string().trim().max(120).optional(),
  location: z.string().trim().max(80).optional(),
  about: z.string().trim().max(3000).optional(),
  skills: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  startingPrice: z.number().int().min(100).max(100000000).optional(),
  negotiationEnabled: z.boolean().optional(),
  name: z.string().trim().min(2).max(80).optional(),
});

r.patch("/me", auth, role("PROVIDER"), ah(async (req, res) => {
  const { name, ...rest } = parse(profileSchema, req.body);
  if (name) await prisma.user.update({ where: { id: req.user.id }, data: { name } });
  const p = await prisma.providerProfile.update({ where: { userId: req.user.id }, data: rest, select: card });
  res.json(p);
}));

r.post("/me/photo", auth, role("PROVIDER"), (req, res, next) => photoUpload.single("photo")(req, res, (err) => {
  if (err?.code === "LIMIT_FILE_SIZE") return next(new HttpError(413, "Profile photos must be 5 MB or smaller"));
  if (err?.name === "MulterError") return next(new HttpError(400, "The profile photo could not be read"));
  next(err);
}), ah(async (req, res) => {
  const file = req.file;
  if (!file) throw new HttpError(400, "Choose a profile photo first");
  const bytes = file.buffer;
  const valid = file.mimetype === "image/jpeg" ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    : file.mimetype === "image/png" ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP";
  if (!valid) throw new HttpError(400, "The selected file is not a valid JPEG, PNG or WebP image");
  const asset = await uploadAsset({ buffer: file.buffer, filename: file.originalname, mime: file.mimetype, resourceType: "image", type: "upload", publicId: `taskbridge/profiles/${req.user.id}`, overwrite: true, invalidate: true });
  const user = await prisma.user.update({ where: { id: req.user.id }, data: { photoUrl: asset.secure_url }, select: { photoUrl: true } });
  res.json(user);
}));

r.get("/me/verification", auth, role("PROVIDER"), ah(async (req, res) => {
  const p = await prisma.providerProfile.findUnique({
    where: { userId: req.user.id },
    select: { verificationStatus: true, verificationRequestedAt: true, verifiedAt: true, verificationNote: true, headline: true, about: true, skills: true, works: { select: { id: true } } },
  });
  res.json(p);
}));

r.get("/me/reviews", auth, role("PROVIDER"), ah(async (req, res) => {
  const [profile, reviews] = await Promise.all([
    prisma.providerProfile.findUnique({ where: { userId: req.user.id }, select: { ratingAvg: true, ratingCount: true } }),
    prisma.review.findMany({
      where: { providerId: req.user.id }, orderBy: { createdAt: "desc" }, take: 50,
      select: {
        id: true, rating: true, comment: true, createdAt: true,
        job: { select: { title: true, customer: { select: { name: true } } } },
      },
    }),
  ]);
  res.json({ ratingAvg: profile?.ratingAvg || 0, ratingCount: profile?.ratingCount || 0, reviews });
}));

r.get("/me/summary", auth, role("PROVIDER"), ah(async (req, res) => {
  const [completedTasks, earned, paidOut] = await Promise.all([
    prisma.job.count({ where: { providerId: req.user.id, status: "COMPLETED" } }),
    prisma.payout.aggregate({ where: { providerId: req.user.id }, _sum: { amount: true } }),
    prisma.payout.aggregate({ where: { providerId: req.user.id, status: "PAID" }, _sum: { amount: true } }),
  ]);
  res.json({
    completedTasks,
    earnedPaise: earned._sum.amount || 0,
    paidOutPaise: paidOut._sum.amount || 0,
  });
}));

const workSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).default(""),
  link: z.string().trim().url().refine((u) => /^https?:/i.test(u), "Link must start with http or https").optional().or(z.literal("").transform(() => undefined)),
});

r.post("/me/works", auth, role("PROVIDER"), ah(async (req, res) => {
  const d = parse(workSchema, req.body);
  const work = await prisma.portfolioItem.create({ data: { ...d, providerId: req.user.id } });
  res.status(201).json(work);
}));

r.patch("/me/works/:id", auth, role("PROVIDER"), ah(async (req, res) => {
  const d = parse(workSchema, req.body);
  const n = await prisma.portfolioItem.updateMany({ where: { id: req.params.id, providerId: req.user.id }, data: { ...d, link: d.link ?? null } });
  if (!n.count) throw new HttpError(404, "Work item not found");
  res.json({ ok: true });
}));

r.delete("/me/works/:id", auth, role("PROVIDER"), ah(async (req, res) => {
  await prisma.portfolioItem.deleteMany({ where: { id: req.params.id, providerId: req.user.id } });
  res.json({ ok: true });
}));

r.get("/:id", ah(async (req, res) => {
  const p = await prisma.providerProfile.findUnique({
    where: { userId: req.params.id },
    select: { ...card, works: { orderBy: { createdAt: "desc" } }, reviews: { orderBy: { createdAt: "desc" }, take: 20, select: { rating: true, comment: true, createdAt: true, job: { select: { title: true, customer: { select: { name: true } } } } } } },
  });
  if (!p) throw new HttpError(404, "Provider not found");
  res.json(p);
}));

export default r;
