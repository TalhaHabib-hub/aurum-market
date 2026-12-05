import { Notification, User } from '../models/index.js';
import { emitToUser } from './realtime.js';
import { sendEmail } from './email.service.js';
export async function notify(userId: unknown, type: string, title: string, body?: string, data?: Record<string, unknown>, opts: { email?: boolean } = {}) {
  if (!userId) return;
  const n = await Notification.create({ user: userId, type, title, body, data });
  emitToUser(userId, 'notification', { id: String(n._id), type, title, body, data, createdAt: n.createdAt });
  if (opts.email) {
    const u = await User.findById(userId).select('email').lean();
    if (u?.email) await sendEmail(u.email, title, body ?? title);
  }
}
export async function notifyMany(userIds: unknown[], type: string, title: string, body?: string, data?: Record<string, unknown>) {
  await Promise.all(userIds.map((u) => notify(u, type, title, body, data)));
}
export async function notifyRole(role: string, type: string, title: string, body?: string, data?: Record<string, unknown>) {
  const users = await User.find({ role, status: 'active' }).select('_id').lean();
  await notifyMany(users.map((u) => u._id), type, title, body, data);
}
