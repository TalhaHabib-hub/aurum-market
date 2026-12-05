import mongoose from 'mongoose';
import { Inventory, InventoryMovement, Product, Seller } from '../models/index.js';
import { AppError, badRequest } from '../utils/errors.js';
import { notify } from './notification.service.js';

type Unit = { inventory: string; quantity: number };
async function log(inv: any, type: string, delta: number, extra: { reason?: string; user?: string; order?: unknown } = {}) {
  await InventoryMovement.create({ inventory: inv._id, product: inv.product, sku: inv.sku, type, delta, onHandAfter: inv.onHand, reservedAfter: inv.reserved, reason: extra.reason, user: extra.user, order: extra.order });
}
export async function createInventory(p: { product: unknown; variant?: unknown; sku: string; seller?: unknown; onHand?: number; lowStockThreshold?: number; user?: string }) {
  const inv = await Inventory.create({ product: p.product, variant: p.variant ?? null, sku: p.sku, seller: p.seller ?? null, onHand: p.onHand ?? 0, lowStockThreshold: p.lowStockThreshold ?? 5 });
  await log(inv, 'initial', inv.onHand, { user: p.user, reason: 'Initial stock' });
  await refreshProductStock(p.product);
  return inv;
}
/** Recompute denormalised stock and flip active <-> out_of_stock. */
export async function refreshProductStock(productId: unknown) {
  const agg = await Inventory.aggregate([{ $match: { product: new mongoose.Types.ObjectId(String(productId)) } }, { $group: { _id: null, total: { $sum: { $subtract: ['$onHand', '$reserved'] } } } }]);
  const total = Math.max(0, agg[0]?.total ?? 0);
  const p = await Product.findById(productId).select('status stockTotal');
  if (!p) return;
  let status = p.status;
  if (total === 0 && p.status === 'active') status = 'out_of_stock';
  else if (total > 0 && p.status === 'out_of_stock') status = 'active';
  await Product.updateOne({ _id: p._id }, { $set: { stockTotal: total, status } });
}
/** Atomically reserve stock: the condition and the increment are one MongoDB operation, so two buyers can never oversell. */
export async function reserve(units: Unit[], order?: unknown) {
  const done: Unit[] = [];
  try {
    for (const u of units) {
      const inv = await Inventory.findOneAndUpdate(
        { _id: u.inventory, $expr: { $gte: [{ $subtract: ['$onHand', '$reserved'] }, u.quantity] } },
        { $inc: { reserved: u.quantity } }, { new: true });
      if (!inv) { const cur = await Inventory.findById(u.inventory).lean(); throw new AppError(409, `Insufficient stock for ${cur?.sku ?? 'item'}`, 'out_of_stock', { inventory: u.inventory, available: cur ? cur.onHand - cur.reserved : 0 }); }
      done.push(u); await log(inv, 'reserve', -u.quantity, { order });
    }
  } catch (e) { await release(done, order, 'Rolled back failed reservation').catch(() => undefined); throw e; }
  await Promise.all([...new Set(units.map((u) => u.inventory))].map(async (id) => { const i = await Inventory.findById(id).select('product'); if (i) await refreshProductStock(i.product); }));
}
export async function release(units: Unit[], order?: unknown, reason = 'Reservation released') {
  for (const u of units) {
    const inv = await Inventory.findOneAndUpdate({ _id: u.inventory, reserved: { $gte: u.quantity } }, { $inc: { reserved: -u.quantity } }, { new: true });
    if (inv) { await log(inv, 'release', u.quantity, { order, reason }); await refreshProductStock(inv.product); }
  }
}
/** Shipment: stock physically leaves — onHand and reserved both go down. */
export async function commitSale(units: Unit[], order?: unknown) {
  for (const u of units) {
    const inv = await Inventory.findOneAndUpdate({ _id: u.inventory, reserved: { $gte: u.quantity }, onHand: { $gte: u.quantity } }, { $inc: { onHand: -u.quantity, reserved: -u.quantity } }, { new: true });
    if (!inv) throw new AppError(409, 'Inventory inconsistency while committing sale', 'inventory_conflict', u);
    await log(inv, 'sale', -u.quantity, { order });
    await Product.updateOne({ _id: inv.product }, { $inc: { soldCount: u.quantity } });
    await refreshProductStock(inv.product); await lowStockCheck(inv);
  }
}
export async function restock(units: Unit[], order?: unknown, reason = 'Customer return') {
  for (const u of units) {
    const inv = await Inventory.findOneAndUpdate({ _id: u.inventory }, { $inc: { onHand: u.quantity } }, { new: true });
    if (inv) { await log(inv, 'return', u.quantity, { order, reason }); await refreshProductStock(inv.product); }
  }
}
export async function adjust(inventoryId: string, input: { delta?: number; set?: number; reason?: string }, userId: string) {
  let filter: Record<string, unknown> = { _id: inventoryId }; let update: Record<string, unknown>; let delta: number;
  if (input.set !== undefined) {
    const cur = await Inventory.findById(inventoryId); if (!cur) throw new AppError(404, 'Inventory record not found');
    if (input.set < cur.reserved) throw badRequest(`Cannot set below reserved quantity (${cur.reserved})`);
    delta = input.set - cur.onHand; update = { $set: { onHand: input.set } }; filter = { _id: inventoryId, onHand: cur.onHand };
  } else {
    delta = input.delta ?? 0;
    filter = { _id: inventoryId, $expr: { $gte: [{ $subtract: [{ $add: ['$onHand', delta] }, '$reserved'] }, 0] } }; update = { $inc: { onHand: delta } };
  }
  const inv = await Inventory.findOneAndUpdate(filter, update, { new: true });
  if (!inv) throw new AppError(409, 'Adjustment rejected: would go below reserved stock, or the record changed. Reload and retry.', 'conflict');
  await log(inv, delta >= 0 ? 'restock' : 'adjustment', delta, { reason: input.reason ?? 'Manual adjustment', user: userId });
  await refreshProductStock(inv.product); await lowStockCheck(inv);
  return inv;
}
async function lowStockCheck(inv: any) {
  const available = inv.onHand - inv.reserved;
  if (available > inv.lowStockThreshold || !inv.seller) return;
  const s = await Seller.findById(inv.seller).select('user').lean();
  if (s) await notify(s.user, 'stock_alert', `Low stock: ${inv.sku}`, `Only ${available} unit(s) left (threshold ${inv.lowStockThreshold}).`, { sku: inv.sku, product: String(inv.product) });
}
export async function lowStockList(sellerId?: string) {
  const match: Record<string, unknown> = { $expr: { $lte: [{ $subtract: ['$onHand', '$reserved'] }, '$lowStockThreshold'] } };
  if (sellerId) match.seller = new mongoose.Types.ObjectId(sellerId);
  return Inventory.find(match).populate('product', 'title slug images status').sort({ onHand: 1 }).limit(200).lean();
}
