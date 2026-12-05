import mongoose from 'mongoose';
import { Order, SellerSubOrder, OrderItem, User, Product, Refund, Commission, Payout, Inventory, Wishlist, Seller, Shipment, Review, SupportTicket } from '../models/index.js';
import { round2 } from '../utils/helpers.js';

const oid = (v: string) => new mongoose.Types.ObjectId(v);
export type Range = { from?: Date; to?: Date; granularity?: 'day' | 'month' };
export function parseRange(q: Record<string, unknown>): Range {
  const to = q.to ? new Date(String(q.to)) : new Date(); const from = q.from ? new Date(String(q.from)) : new Date(to.getTime() - 29 * 864e5);
  return { from: Number.isNaN(+from) ? new Date(Date.now() - 29 * 864e5) : from, to: Number.isNaN(+to) ? new Date() : to, granularity: q.granularity === 'month' ? 'month' : 'day' };
}
const bucket = (g: string, f = '$placedAt') => ({ $dateToString: { format: g === 'month' ? '%Y-%m' : '%Y-%m-%d', date: f } });
const sum = (r: any[], k = 'v') => r[0]?.[k] ?? 0;

export async function adminOverview(r: Range) {
  const live = { status: { $nin: ['cancelled'] }, placedAt: { $gte: r.from, $lte: r.to } };
  const [orders, byStatus, series, newCustomers, customerSeries, topProducts, topSellers, byCategory, refunds, returnsCount, deliveredCount, commissions, inventory, totalCustomers, totalSellers, pendingSellers, pendingProducts, openTickets] = await Promise.all([
    Order.aggregate([{ $match: live }, { $group: { _id: null, count: { $sum: 1 }, gross: { $sum: '$total' }, tax: { $sum: '$tax' }, shipping: { $sum: '$shippingFee' }, discounts: { $sum: '$couponDiscount' } } }]),
    Order.aggregate([{ $match: { placedAt: { $gte: r.from, $lte: r.to } } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Order.aggregate([{ $match: live }, { $group: { _id: bucket(r.granularity!), orders: { $sum: 1 }, revenue: { $sum: '$total' } } }, { $sort: { _id: 1 } }]),
    User.countDocuments({ role: 'customer', createdAt: { $gte: r.from, $lte: r.to } }),
    User.aggregate([{ $match: { role: 'customer', createdAt: { $gte: r.from, $lte: r.to } } }, { $group: { _id: bucket(r.granularity!, '$createdAt'), customers: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    OrderItem.aggregate([{ $lookup: { from: 'orders', localField: 'order', foreignField: '_id', as: 'o' } }, { $unwind: '$o' }, { $match: { 'o.status': { $ne: 'cancelled' }, 'o.placedAt': { $gte: r.from, $lte: r.to } } }, { $group: { _id: '$product', title: { $first: '$title' }, units: { $sum: '$quantity' }, revenue: { $sum: '$lineTotal' } } }, { $sort: { revenue: -1 } }, { $limit: 10 }]),
    SellerSubOrder.aggregate([{ $match: { seller: { $ne: null }, status: { $ne: 'cancelled' }, createdAt: { $gte: r.from, $lte: r.to } } }, { $group: { _id: '$seller', orders: { $sum: 1 }, revenue: { $sum: '$total' }, commission: { $sum: '$commissionAmount' } } }, { $sort: { revenue: -1 } }, { $limit: 10 }, { $lookup: { from: 'sellers', localField: '_id', foreignField: '_id', as: 's' } }, { $project: { orders: 1, revenue: 1, commission: 1, name: { $arrayElemAt: ['$s.businessName', 0] } } }]),
    OrderItem.aggregate([{ $lookup: { from: 'orders', localField: 'order', foreignField: '_id', as: 'o' } }, { $unwind: '$o' }, { $match: { 'o.status': { $ne: 'cancelled' }, 'o.placedAt': { $gte: r.from, $lte: r.to } } }, { $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'p' } }, { $unwind: '$p' }, { $lookup: { from: 'categories', localField: 'p.category', foreignField: '_id', as: 'c' } }, { $group: { _id: { $arrayElemAt: ['$c.name', 0] }, revenue: { $sum: '$lineTotal' }, units: { $sum: '$quantity' } } }, { $sort: { revenue: -1 } }, { $limit: 8 }]),
    Refund.aggregate([{ $match: { createdAt: { $gte: r.from, $lte: r.to } } }, { $group: { _id: '$status', count: { $sum: 1 }, amount: { $sum: '$amount' } } }]),
    Refund.countDocuments({ type: 'return', createdAt: { $gte: r.from, $lte: r.to } }),
    SellerSubOrder.countDocuments({ deliveredAt: { $gte: r.from, $lte: r.to } }),
    Commission.aggregate([{ $match: { status: { $ne: 'reversed' }, createdAt: { $gte: r.from, $lte: r.to } } }, { $group: { _id: null, v: { $sum: '$amount' } } }]),
    Inventory.aggregate([{ $lookup: { from: 'products', localField: 'product', foreignField: '_id', as: 'p' } }, { $unwind: '$p' }, { $group: { _id: null, units: { $sum: '$onHand' }, reserved: { $sum: '$reserved' }, low: { $sum: { $cond: [{ $and: [{ $gt: [{ $subtract: ['$onHand', '$reserved'] }, 0] }, { $lte: [{ $subtract: ['$onHand', '$reserved'] }, '$lowStockThreshold'] }] }, 1, 0] } }, out: { $sum: { $cond: [{ $lte: [{ $subtract: ['$onHand', '$reserved'] }, 0] }, 1, 0] } }, value: { $sum: { $multiply: ['$onHand', '$p.finalPrice'] } } } }]),
    User.countDocuments({ role: 'customer' }), Seller.countDocuments({ status: 'approved' }), Seller.countDocuments({ status: 'pending' }), Product.countDocuments({ status: 'pending_approval' }), SupportTicket.countDocuments({ status: { $in: ['open', 'in_progress'] } }),
  ]);
  const o = orders[0] ?? { count: 0, gross: 0, tax: 0, shipping: 0, discounts: 0 };
  const refunded = refunds.filter((x) => x._id === 'refunded').reduce((s, x) => s + x.amount, 0);
  return {
    range: { from: r.from, to: r.to },
    kpis: { totalOrders: o.count, totalSales: o.count, grossRevenue: round2(o.gross), refunded: round2(refunded), netRevenue: round2(o.gross - refunded), platformCommission: round2(sum(commissions)), averageOrderValue: o.count ? round2(o.gross / o.count) : 0, newCustomers, totalCustomers, activeSellers: totalSellers, returnRate: deliveredCount ? round2((returnsCount / deliveredCount) * 100) : 0, discountsGiven: round2(o.discounts) },
    queues: { pendingSellers, pendingProducts, openTickets }, ordersByStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.count])), revenueSeries: series, customerSeries, topProducts, topSellers, salesByCategory: byCategory,
    refundStats: refunds.map((x) => ({ status: x._id, count: x.count, amount: round2(x.amount) })), inventory: { units: inventory[0]?.units ?? 0, reserved: inventory[0]?.reserved ?? 0, lowStock: inventory[0]?.low ?? 0, outOfStock: inventory[0]?.out ?? 0, valueAtRetail: round2(inventory[0]?.value ?? 0) },
  };
}
export async function sellerOverview(sellerId: string, r: Range) {
  const sid = oid(sellerId); const base = { seller: sid, status: { $ne: 'cancelled' }, createdAt: { $gte: r.from, $lte: r.to } };
  const [tot, series, best, status, comm, payouts, stock, reviews] = await Promise.all([
    SellerSubOrder.aggregate([{ $match: base }, { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: '$total' }, commission: { $sum: '$commissionAmount' }, earnings: { $sum: '$sellerEarning' } } }]),
    SellerSubOrder.aggregate([{ $match: base }, { $group: { _id: bucket(r.granularity!, '$createdAt'), orders: { $sum: 1 }, revenue: { $sum: '$total' } } }, { $sort: { _id: 1 } }]),
    OrderItem.aggregate([{ $match: { seller: sid, createdAt: { $gte: r.from, $lte: r.to } } }, { $lookup: { from: 'sellersuborders', localField: 'subOrder', foreignField: '_id', as: 's' } }, { $unwind: '$s' }, { $match: { 's.status': { $ne: 'cancelled' } } }, { $group: { _id: '$product', title: { $first: '$title' }, units: { $sum: '$quantity' }, revenue: { $sum: '$lineTotal' } } }, { $sort: { units: -1 } }, { $limit: 8 }]),
    SellerSubOrder.aggregate([{ $match: { seller: sid } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Commission.aggregate([{ $match: { seller: sid } }, { $group: { _id: '$status', amount: { $sum: '$amount' }, earning: { $sum: '$sellerEarning' } } }]),
    Payout.aggregate([{ $match: { seller: sid } }, { $group: { _id: '$status', amount: { $sum: '$amount' } } }]),
    Inventory.aggregate([{ $match: { seller: sid } }, { $group: { _id: null, skus: { $sum: 1 }, units: { $sum: '$onHand' }, low: { $sum: { $cond: [{ $and: [{ $gt: [{ $subtract: ['$onHand', '$reserved'] }, 0] }, { $lte: [{ $subtract: ['$onHand', '$reserved'] }, '$lowStockThreshold'] }] }, 1, 0] } }, out: { $sum: { $cond: [{ $lte: [{ $subtract: ['$onHand', '$reserved'] }, 0] }, 1, 0] } } } }]),
    Review.countDocuments({ product: { $in: await Product.find({ seller: sid }).distinct('_id') }, 'sellerReply.body': { $exists: false } }),
  ]);
  const t = tot[0] ?? { orders: 0, revenue: 0, commission: 0, earnings: 0 };
  const m = (k: string, f: string) => round2(comm.find((c) => c._id === k)?.[f] ?? 0);
  return { range: { from: r.from, to: r.to }, kpis: { orders: t.orders, revenue: round2(t.revenue), commission: round2(t.commission), netEarnings: round2(t.earnings), averageOrderValue: t.orders ? round2(t.revenue / t.orders) : 0 }, revenueSeries: series, bestSellers: best, ordersByStatus: Object.fromEntries(status.map((s) => [s._id, s.count])),
    commissions: { pending: m('pending', 'earning'), payable: m('payable', 'earning'), paid: m('paid', 'earning') }, payouts: Object.fromEntries(payouts.map((p) => [p._id, round2(p.amount)])), stock: { skus: stock[0]?.skus ?? 0, units: stock[0]?.units ?? 0, lowStock: stock[0]?.low ?? 0, outOfStock: stock[0]?.out ?? 0 }, unansweredReviews: reviews };
}
export async function customerOverview(userId: string) {
  const uid = oid(userId);
  const [tot, monthly, wl, recent] = await Promise.all([
    Order.aggregate([{ $match: { customer: uid, status: { $ne: 'cancelled' } } }, { $group: { _id: null, orders: { $sum: 1 }, spent: { $sum: '$total' } } }]),
    Order.aggregate([{ $match: { customer: uid, status: { $ne: 'cancelled' } } }, { $group: { _id: bucket('month'), spent: { $sum: '$total' }, orders: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $limit: 12 }]),
    Wishlist.findOne({ user: uid }).select('products').lean(),
    OrderItem.aggregate([{ $lookup: { from: 'orders', localField: 'order', foreignField: '_id', as: 'o' } }, { $unwind: '$o' }, { $match: { 'o.customer': uid } }, { $sort: { createdAt: -1 } }, { $limit: 8 }, { $project: { title: 1, image: 1, unitPrice: 1, quantity: 1, product: 1, createdAt: 1 } }]),
  ]);
  return { orders: tot[0]?.orders ?? 0, totalSpent: round2(tot[0]?.spent ?? 0), spendingByMonth: monthly, wishlistCount: wl?.products?.length ?? 0, recentPurchases: recent };
}
export async function deliveryOverview(staffId: string) {
  const sid = oid(staffId);
  const [byStatus, done, fails] = await Promise.all([
    Shipment.aggregate([{ $match: { deliveryStaff: sid } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Shipment.aggregate([{ $match: { deliveryStaff: sid, status: 'delivered', pickedUpAt: { $ne: null } } }, { $group: { _id: null, n: { $sum: 1 }, avgMs: { $avg: { $subtract: ['$deliveredAt', '$pickedUpAt'] } }, cod: { $sum: '$codAmount' } } }]),
    Shipment.countDocuments({ deliveryStaff: sid, status: 'failed' }),
  ]);
  const total = byStatus.reduce((s, x) => s + x.count, 0); const delivered = byStatus.find((x) => x._id === 'delivered')?.count ?? 0;
  return { byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.count])), delivered, failed: fails, successRate: total ? round2((delivered / total) * 100) : 0, avgDeliveryHours: done[0]?.avgMs ? round2(done[0].avgMs / 3600000) : 0, codCollected: round2(done[0]?.cod ?? 0) };
}
