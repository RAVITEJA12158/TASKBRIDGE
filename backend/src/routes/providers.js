import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { ah, HttpError, parse } from "../lib/http.js";
import { auth, role } from "../lib/auth.js";

const r = Router();
const card = { userId: true, headline: true, location: true, about: true, skills: true, startingPrice: true, negotiationEnabled: true, ratingAvg: true, ratingCount: true, jobsDone: true, verificationStatus: true, user: { select: { name: true } } };

r.get("/", ah(async (req, res) => {
  const q = String(req.query.q || "").trim();
  const where = q ? { OR: [
    { headline: { contains: q, mode: "insensitive" } },
    { about: { contains: q, mode: "insensitive" } },
    { skills: { has: q } },
    { user: { name: { contains: q, mode: "insensitive" } } },
  ] } : {};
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

r.get("/me/verification", auth, role("PROVIDER"), ah(async (req, res) => {
  const p = await prisma.providerProfile.findUnique({
    where: { userId: req.user.id },
    select: { verificationStatus: true, verificationRequestedAt: true, verifiedAt: true, verificationNote: true, headline: true, about: true, skills: true, works: { select: { id: true } } },
  });
  res.json(p);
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
