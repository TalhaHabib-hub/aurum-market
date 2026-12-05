import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env.js';
import { badRequest } from '../utils/errors.js';

/** Storage abstraction: local disk by default, Cloudinary when CLOUDINARY_* is configured. */
const MAGIC: { ext: string; mime: string; test: (b: Buffer) => boolean }[] = [
  { ext: 'jpg', mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', mime: 'image/png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: 'gif', mime: 'image/gif', test: (b) => b.subarray(0, 4).toString('latin1') === 'GIF8' },
  { ext: 'webp', mime: 'image/webp', test: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
  { ext: 'pdf', mime: 'application/pdf', test: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
];
export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 8 } });
export const csvUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
export const uploadsRoot = () => path.resolve(env.uploadsDir);
export const cloudinaryEnabled = () => Boolean(env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret);

export async function storeFile(file: Express.Multer.File, folder = 'misc', allowPdf = false) {
  // never trust client-supplied mimetype/extension: sniff the bytes
  const kind = MAGIC.find((m) => m.test(file.buffer));
  if (!kind || (kind.ext === 'pdf' && !allowPdf)) throw badRequest('Unsupported file type. Allowed: JPG, PNG, GIF, WebP' + (allowPdf ? ', PDF' : ''));
  if (cloudinaryEnabled()) {
    const ts = Math.floor(Date.now() / 1000); const fld = `ecommerce/${folder}`;
    const signature = crypto.createHash('sha1').update(`folder=${fld}&timestamp=${ts}${env.cloudinary.apiSecret}`).digest('hex');
    const fd = new FormData(); fd.append('file', new Blob([new Uint8Array(file.buffer)], { type: kind.mime }), `upload.${kind.ext}`); fd.append('api_key', env.cloudinary.apiKey); fd.append('timestamp', String(ts)); fd.append('folder', fld); fd.append('signature', signature);
    const r = await fetch(`https://api.cloudinary.com/v1_1/${env.cloudinary.cloudName}/auto/upload`, { method: 'POST', body: fd });
    const j = (await r.json()) as { secure_url?: string; error?: { message: string } };
    if (!r.ok || !j.secure_url) throw badRequest(`Cloud upload failed: ${j.error?.message ?? r.status}`);
    return { url: j.secure_url, provider: 'cloudinary' };
  }
  const safeFolder = folder.replace(/[^a-z0-9_-]/gi, '');
  const dir = path.join(uploadsRoot(), safeFolder); await fs.mkdir(dir, { recursive: true });
  const name = `${crypto.randomBytes(12).toString('hex')}.${kind.ext}`;
  await fs.writeFile(path.join(dir, name), file.buffer);
  return { url: `/uploads/${safeFolder}/${name}`, provider: 'local' };
}
