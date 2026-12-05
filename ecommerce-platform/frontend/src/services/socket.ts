import { io, Socket } from 'socket.io-client';
let s: Socket | null = null;
type Handler = (payload: unknown) => void;
const handlers = new Map<string, Set<Handler>>();
export function connectSocket(token: string) {
  if (s?.connected) return;
  s?.disconnect();
  s = io('/', { auth: { token }, transports: ['websocket', 'polling'], reconnectionAttempts: 5 });
  handlers.forEach((set, ev) => set.forEach((h) => s!.on(ev, h)));
}
export const disconnectSocket = () => { s?.disconnect(); s = null; };
export function onSocket(event: string, h: Handler) {
  if (!handlers.has(event)) handlers.set(event, new Set()); handlers.get(event)!.add(h); s?.on(event, h);
  return () => { handlers.get(event)?.delete(h); s?.off(event, h); };
}
