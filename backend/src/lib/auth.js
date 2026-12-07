import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { HttpError, ah } from "./http.js";

export const sign = (u) => jwt.sign({ sub: u.id, role: u.role }, config.jwtSecret, { expiresIn: "7d" });
export const verify = (token) => jwt.verify(token, config.jwtSecret);

export const auth = ah(async (req, _res, next) => {
  const token = (req.headers.authorization || "").replace(/^Bearer /, "");
  if (!token) throw new HttpError(401, "Please sign in");
  let payload;
  try {
    payload = verify(token);
  } catch {
    throw new HttpError(401, "Your session has expired. Please sign in again");
  }
  const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, name: true, email: true, role: true } });
  if (!user) throw new HttpError(401, "Account not found");
  req.user = user;
  next();
});

export const role = (...roles) => (req, _res, next) => (roles.includes(req.user.role) ? next() : next(new HttpError(403, "You are not allowed to do this")));
