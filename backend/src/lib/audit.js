import { prisma } from "../db.js";
export const audit = (actorId, action, meta) => prisma.auditLog.create({ data: { actorId, action, meta } }).catch(() => {});
