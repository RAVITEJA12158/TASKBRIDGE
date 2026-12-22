import { Server } from "socket.io";
import { config } from "./config.js";
import { verify } from "./lib/auth.js";
import { prisma } from "./db.js";

let io;

// Sockets only broadcast "something changed" to people in a job room.
// All writes go through the REST API, so every rule is enforced in one place.
export function initRealtime(server) {
  io = new Server(server, {
    cors: {
      origin(origin, callback) {
        callback(null, !origin || config.clientOrigins.includes(origin));
      },
    },
  });
  io.use(async (socket, next) => {
    try {
      const payload = verify(socket.handshake.auth?.token);
      const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, role: true } });
      if (!user) throw new Error("unauthorized");
      socket.data.user = { sub: user.id, role: user.role };
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });
  io.on("connection", (socket) => {
    const user = socket.data.user;
    if (user?.sub) socket.join(`user:${user.sub}`);
    socket.on("job:join", async (jobId, ack) => {
      const respond = typeof ack === "function" ? ack : () => {};
      try {
        const job = await prisma.job.findUnique({ where: { id: String(jobId) }, select: { customerId: true, providerId: true } });
        const u = socket.data.user;
        const allowed = job && (u.role === "ADMIN" || [job.customerId, job.providerId].includes(u.sub));
        if (allowed) socket.join(`job:${jobId}`);
        respond({ ok: Boolean(allowed) });
      } catch {
        respond({ ok: false });
      }
    });
  });
}

export const emitJob = (jobId, event = "job:changed") => io?.to(`job:${jobId}`).emit(event);
export const emitUser = (userId, event, payload) => io?.to(`user:${userId}`).emit(event, payload);
