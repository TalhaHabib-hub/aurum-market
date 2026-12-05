import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
let io: Server | null = null;
export function initSocket(http: HttpServer) {
  io = new Server(http, { cors: { origin: env.clientUrl, credentials: true } });
  io.use((socket, next) => {
    try {
      const token = String(socket.handshake.auth?.token ?? '');
      const p = jwt.verify(token, env.jwtAccessSecret) as { sub: string; role: string };
      socket.data.userId = p.sub; socket.data.role = p.role; next();
    } catch { next(new Error('unauthorized')); }
  });
  io.on('connection', (s) => { s.join(`user:${s.data.userId}`); s.join(`role:${s.data.role}`); });
  return io;
}
export const emitToUser = (userId: unknown, event: string, payload: unknown) => { io?.to(`user:${String(userId)}`).emit(event, payload); };
export const emitToRole = (role: string, event: string, payload: unknown) => { io?.to(`role:${role}`).emit(event, payload); };
