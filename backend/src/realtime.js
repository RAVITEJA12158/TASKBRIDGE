import { Server } from "socket.io";
import { config } from "./config.js";
import { verify } from "./lib/auth.js";
import { prisma } from "./db.js";

let io;

// Sockets only broadcast "something changed" to people in a job room.
// All writes go through the REST API, so every rule is enforced in one place.
export function initRealtime(server) {
  io = new Server(server, { cors: { origin: config.clientUrl } });
  io.use((socket, next) => {
    try {
      socket.data.user = verify(socket.handshake.auth?.token);
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });
  io.on("connection", (socket) => {
    const user = socket.data.user;
    if (user?.sub) socket.join(`user:${user.sub}`);
    socket.on("job:join", async (jobId, ack) => {
      const job = await prisma.job.findUnique({ where: { id: String(jobId) }, select: { customerId: true, providerId: true } });
      const u = socket.data.user;
      const allowed = job && (u.role === "ADMIN" || [job.customerId, job.providerId].includes(u.sub));
      if (allowed) socket.join(`job:${jobId}`);
      ack?.({ ok: Boolean(allowed) });
    });
  });
}

export const emitJob = (jobId, event = "job:changed") => io?.to(`job:${jobId}`).emit(event);
export const emitUser = (userId, event, payload) => io?.to(`user:${userId}`).emit(event, payload);
