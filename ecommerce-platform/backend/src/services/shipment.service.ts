import { Shipment, SellerSubOrder, Order } from '../models/index.js';
import { badRequest, forbidden, notFound, AppError } from '../utils/errors.js';
import { updateSubOrderStatus } from './order.service.js';
import { notify } from './notification.service.js';
import { emitToUser } from './realtime.js';

const NEXT: Record<string, string[]> = { pending_pickup: ['picked_up', 'failed'], picked_up: ['in_transit', 'out_for_delivery', 'failed'], in_transit: ['out_for_delivery', 'failed', 'delivered'], out_for_delivery: ['delivered', 'failed'], failed: ['out_for_delivery', 'returned'], delivered: [], returned: [] };

export async function assignShipment(shipmentId: string, staffId: string, actorId: string) {
  const sh = await Shipment.findById(shipmentId); if (!sh) throw notFound('Shipment not found');
  if (['delivered', 'returned'].includes(sh.status)) throw badRequest('Shipment already closed');
  sh.deliveryStaff = staffId as never; sh.events.push({ status: 'assigned', note: 'Assigned to delivery staff', by: actorId } as never); await sh.save();
  await notify(staffId, 'delivery', 'New delivery assigned', sh.trackingNumber, { shipmentId: String(sh._id) });
  return sh;
}
export async function updateDelivery(shipmentId: string, staffId: string, input: { status: string; note?: string; location?: string; receivedBy?: string; failedReason?: string; photoUrl?: string }) {
  const sh = await Shipment.findById(shipmentId); if (!sh) throw notFound('Shipment not found');
  if (String(sh.deliveryStaff) !== staffId) throw forbidden('This delivery is not assigned to you');
  if (!(NEXT[sh.status] ?? []).includes(input.status)) throw badRequest(`Cannot move shipment from "${sh.status}" to "${input.status}"`);
  const set: Record<string, unknown> = { status: input.status };
  if (input.status === 'picked_up') set.pickedUpAt = new Date();
  if (input.status === 'failed') { set.failedReason = input.failedReason ?? input.note; }
  if (input.status === 'delivered') set.proof = { receivedBy: input.receivedBy, note: input.note, photoUrl: input.photoUrl, at: new Date() };
  const upd = await Shipment.findOneAndUpdate({ _id: sh._id, status: sh.status }, { $set: set, ...(input.status === 'failed' ? { $inc: { attempts: 1 } } : {}), $push: { events: { status: input.status, note: input.note, location: input.location, by: staffId } } }, { new: true });
  if (!upd) throw new AppError(409, 'Shipment changed meanwhile, reload and retry', 'conflict');
  const map: Record<string, string> = { picked_up: 'shipped', in_transit: 'shipped', out_for_delivery: 'out_for_delivery', delivered: 'delivered' };
  const sub = await SellerSubOrder.findById(sh.subOrder);
  if (sub && map[input.status] && sub.status !== map[input.status]) {
    // walk the sub-order forward through any intermediate steps so the state machine stays honest
    const order: string[] = ['shipped', 'out_for_delivery', 'delivered']; let cur: string = sub.status;
    for (const step of order.slice(order.indexOf(cur) + 1, order.indexOf(map[input.status]) + 1)) { await updateSubOrderStatus(String(sub._id), step, { id: staffId, role: 'delivery' }, input.note, { force: true }); cur = step; }
  }
  const o = await Order.findById(sh.order).select('customer orderNumber');
  if (o) emitToUser(o.customer, 'shipment:update', { orderId: String(o._id), status: input.status, trackingNumber: sh.trackingNumber });
  return upd;
}
