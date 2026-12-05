import { expireUnpaidOrders } from '../services/order.service.js';
import { env } from '../config/env.js';
import { lowStockList } from '../services/inventory.service.js';
import { notifyRole } from '../services/notification.service.js';

/** Lightweight in-process scheduler (swap for BullMQ/cron in multi-instance deployments; see docs). */
export function startJobs() {
  if (env.isTest) return () => undefined;
  const timers: NodeJS.Timeout[] = [];
  const safe = (name: string, fn: () => Promise<unknown>) => async () => { try { const r = await fn(); if (r) console.log(`[job:${name}]`, r); } catch (e) { console.error(`[job:${name}] failed`, (e as Error).message); } };
  timers.push(setInterval(safe('expire-orders', () => expireUnpaidOrders()), 60_000));
  timers.push(setInterval(safe('low-stock', async () => { const l = await lowStockList(); if (l.length) await notifyRole('admin', 'low_stock', `${l.length} items are low on stock`, undefined, undefined); return l.length; }), 6 * 3600_000));
  return () => timers.forEach(clearInterval);
}
