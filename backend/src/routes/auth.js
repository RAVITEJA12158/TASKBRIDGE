import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../db.js";
import { ah, HttpError, parse } from "../lib/http.js";
import { sign, auth } from "../lib/auth.js";

const r = Router();
const shape = { id: true, name: true, email: true, role: true };

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(100),
  role: z.enum(["CUSTOMER", "PROVIDER"]),
});

r.post("/register", ah(async (req, res) => {
  const d = parse(registerSchema, req.body);
  const user = await prisma.user.create({
    data: { name: d.name, email: d.email, role: d.role, passwordHash: await bcrypt.hash(d.password, 12), ...(d.role === "PROVIDER" ? { provider: { create: {} } } : {}) },
    select: shape,
  });
  res.status(201).json({ token: sign(user), user });
}));

r.post("/login", ah(async (req, res) => {
  const d = parse(z.object({ email: z.string().trim().toLowerCase().email(), password: z.string() }), req.body);
  const u = await prisma.user.findUnique({ where: { email: d.email } });
  if (!u || !(await bcrypt.compare(d.password, u.passwordHash))) throw new HttpError(401, "Wrong email or password");
  res.json({ token: sign(u), user: { id: u.id, name: u.name, email: u.email, role: u.role } });
}));

r.get("/me", auth, (req, res) => res.json({ user: req.user }));

export default r;
