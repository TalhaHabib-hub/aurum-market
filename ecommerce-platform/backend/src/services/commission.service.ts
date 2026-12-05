import { Commission, Payout, Seller, User } from '../models/index.js';
import { badRequest, notFound, AppError } from '../utils/errors.js';
import { nextNumber, round2 } from '../utils/helpers.js';
import { getNumber } from './settings.service.js';
import { notify } from './notification.service.js';

export async function balance(sellerId: string) {
  const rows = await Commission.aggregate([{ $match: { seller: new (await import('mongoose')).default.Types.ObjectId(sellerId) } }, { $group: { _id: '$status', earning: { $sum: '$sellerEarning' }, commission: { $sum: '$amount' }, n: { $sum: 1 } } }]);
  const g = (s: string, f = 'earning') => round2(rows.find((r) => r._id === s)?.[f] ?? 0);
  return { pending: g('pending'), payable: g('payable'), paid: g('paid'), platformCommission: round2(rows.filter((r) => r._id !== 'reversed').reduce((s, r) => s + r.commission, 0)), reversed: g('reversed') };
}
/** Seller requests a payout of all (or part of) the payable balance. Commissions are claimed atomically so nothing is paid twice. */
export async function requestPayout(sellerId: string, amount?: number) {
  const seller = await Seller.findById(sellerId); if (!seller) throw notFound('Seller not found');
  if (!seller.payoutMethod?.accountNumber) throw badRequest('Add your payout method in settings first');
  const min = await getNumber('rules.minimumPayout');
  const payable = await Commission.find({ seller: sellerId, status: 'payable', payout: null }).sort({ createdAt: 1 }).lean();
  let total = 0; const picked: typeof payable = [];
  for (const c of payable) { if (amount && total + (c.sellerEarning ?? 0) > amount) break; picked.push(c); total += c.sellerEarning ?? 0; }
  total = round2(total);
  if (!picked.length || total < min) throw badRequest(`Payable balance ${round2(payable.reduce((s, c) => s + (c.sellerEarning ?? 0), 0))} is below the minimum payout of ${min}`);
  const payout = await Payout.create({ payoutNumber: nextNumber('PAY'), seller: sellerId, amount: total, commissions: picked.map((c) => c._id), status: 'requested', method: seller.payoutMethod.type });
  const claimed = await Commission.updateMany({ _id: { $in: picked.map((c) => c._id) }, status: 'payable', payout: null }, { $set: { payout: payout._id } });
  if (claimed.modifiedCount !== picked.length) { await Commission.updateMany({ payout: payout._id }, { $set: { payout: null } }); await Payout.deleteOne({ _id: payout._id }); throw new AppError(409, 'Balance changed, please retry', 'conflict'); }
  return payout;
}
export async function processPayout(payoutId: string, status: 'processing' | 'paid' | 'failed', adminId: string, reference?: string, note?: string) {
  const p = await Payout.findById(payoutId); if (!p) throw notFound('Payout not found');
  if (['paid', 'failed'].includes(p.status)) throw badRequest(`Payout already ${p.status}`);
  p.status = status; p.processedBy = adminId as never; p.reference = reference ?? p.reference; p.note = note; if (status === 'paid') p.paidAt = new Date();
  await p.save();
  if (status === 'paid') await Commission.updateMany({ payout: p._id }, { $set: { status: 'paid' } });
  if (status === 'failed') await Commission.updateMany({ payout: p._id }, { $set: { payout: null } });
  const s = await Seller.findById(p.seller).select('user').lean(); if (s) await notify(s.user, 'payout', `Payout ${p.payoutNumber} ${status}`, undefined, { payoutId: String(p._id) });
  return p;
}
void User;
