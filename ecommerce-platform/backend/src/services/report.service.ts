import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { Order, OrderItem, SellerSubOrder } from '../models/index.js';
import { toCsv } from './product.service.js';
import { getSetting } from './settings.service.js';

const NAVY = '#102A43', GOLD = '#D4AF37', GRAY = '#52606D';
export async function invoicePdf(orderId: string, sellerId?: string): Promise<Buffer> {
  const order = await Order.findById(orderId).lean(); if (!order) throw new Error('Order not found');
  const itemQ: Record<string, unknown> = { order: order._id }; if (sellerId) itemQ.seller = sellerId;
  const items = await OrderItem.find(itemQ).lean();
  const storeName = String(await getSetting('store.name')); const cur = order.currency ?? '';
  const doc = new PDFDocument({ size: 'A4', margin: 48 }); const chunks: Buffer[] = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise<Buffer>((r) => doc.on('end', () => r(Buffer.concat(chunks))));
  doc.rect(0, 0, 595, 90).fill(NAVY); doc.fillColor(GOLD).fontSize(22).text(storeName, 48, 32); doc.fillColor('#fff').fontSize(10).text('TAX INVOICE', 450, 36, { width: 100, align: 'right' });
  doc.fillColor(NAVY).fontSize(10).text(`Invoice for order ${order.orderNumber}`, 48, 110).fillColor(GRAY).text(`Date: ${new Date(order.placedAt ?? Date.now()).toDateString()}`).text(`Payment: ${order.paymentMethod} (${order.paymentStatus})`);
  const a = order.shippingAddress; doc.fillColor(NAVY).text('Ship to', 350, 110).fillColor(GRAY).text([a?.fullName, a?.line1, a?.line2, `${a?.city ?? ''} ${a?.postalCode ?? ''}`, a?.country].filter(Boolean).join('\n'), 350, 124, { width: 200 });
  let y = 210; doc.fillColor(NAVY).fontSize(9).text('ITEM', 48, y).text('QTY', 330, y).text('UNIT', 380, y).text('TOTAL', 470, y, { width: 80, align: 'right' }); y += 14; doc.moveTo(48, y).lineTo(547, y).strokeColor(GOLD).stroke(); y += 8;
  for (const i of items) { if (y > 740) { doc.addPage(); y = 60; } doc.fillColor('#1f2933').fontSize(9).text(i.title ?? '', 48, y, { width: 270 }).text(String(i.quantity), 330, y).text(`${(i.unitPrice ?? 0).toFixed(2)}`, 380, y).text(`${(i.lineTotal ?? 0).toFixed(2)}`, 470, y, { width: 80, align: 'right' }); y += 22; }
  y += 8; doc.moveTo(300, y).lineTo(547, y).strokeColor('#ccc').stroke(); y += 8;
  const row = (l: string, v: number, bold = false) => { doc.fillColor(bold ? NAVY : GRAY).fontSize(bold ? 11 : 9).text(l, 300, y).text(`${v.toFixed(2)} ${cur}`, 420, y, { width: 127, align: 'right' }); y += bold ? 20 : 15; };
  row('Subtotal', order.subtotal ?? 0); if (order.promotionDiscount) row('Promotions', -order.promotionDiscount); if (order.couponDiscount) row('Coupon', -order.couponDiscount); row('Shipping', order.shippingFee ?? 0); row('Tax', order.tax ?? 0); row('Total', order.total ?? 0, true);
  doc.fillColor(GRAY).fontSize(8).text(`Thank you for shopping with ${storeName}.`, 48, 780, { align: 'center', width: 499 });
  doc.end(); return done;
}
export type Table = { title: string; columns: string[]; rows: (string | number | null)[][] };
export async function salesTable(from: Date, to: Date, sellerId?: string): Promise<Table> {
  const q: Record<string, unknown> = { createdAt: { $gte: from, $lte: to }, status: { $ne: 'cancelled' } }; if (sellerId) q.seller = sellerId;
  const subs = await SellerSubOrder.find(q).populate('order', 'orderNumber placedAt paymentMethod paymentStatus').sort({ createdAt: -1 }).limit(5000).lean();
  return { title: 'Sales report', columns: ['Sub-order', 'Order', 'Date', 'Status', 'Payment', 'Subtotal', 'Discount', 'Shipping', 'Tax', 'Total', 'Commission', 'Seller earning'],
    rows: subs.map((s: any) => [s.number, s.order?.orderNumber ?? '', new Date(s.createdAt).toISOString().slice(0, 10), s.status, `${s.order?.paymentMethod ?? ''}/${s.order?.paymentStatus ?? ''}`, s.subtotal, s.discount, s.shippingFee, s.tax, s.total, s.commissionAmount, s.sellerEarning]) };
}
export const tableCsv = (t: Table) => toCsv([t.columns, ...t.rows]);
export async function tableXlsx(t: Table): Promise<Buffer> {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet(t.title.slice(0, 30)); ws.addRow(t.columns).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF102A43' } };
  for (const r of t.rows) ws.addRow(r.map((v) => (typeof v === 'string' && /^[=+\-@]/.test(v) ? `'${v}` : v)));
  ws.columns.forEach((c) => { c.width = 16; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export async function tablePdf(t: Table): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30 }); const chunks: Buffer[] = []; doc.on('data', (c) => chunks.push(c));
  const done = new Promise<Buffer>((r) => doc.on('end', () => r(Buffer.concat(chunks))));
  doc.fillColor(NAVY).fontSize(16).text(t.title); doc.fontSize(7).fillColor(GRAY).text(`Generated ${new Date().toISOString()}`); doc.moveDown();
  const w = (842 - 60) / t.columns.length; let y = doc.y;
  const line = (cells: unknown[], bold: boolean) => { if (y > 540) { doc.addPage(); y = 30; } cells.forEach((c, i) => doc.fillColor(bold ? NAVY : '#1f2933').fontSize(7).text(String(c ?? '').slice(0, 22), 30 + i * w, y, { width: w - 4 })); y += 13; };
  line(t.columns, true); for (const r of t.rows.slice(0, 600)) line(r, false); doc.end(); return done;
}
