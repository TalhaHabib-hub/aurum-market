import { Router } from 'express';
import { Model } from 'mongoose';
import { ZodTypeAny } from 'zod';
import { requirePermission } from '../middleware/auth.js';
import { validate } from '../middleware/common.js';
import { wrap, pageParams, pageMeta, slugify, randomToken } from '../utils/helpers.js';
import { notFound, conflict } from '../utils/errors.js';
import { audit } from '../services/audit.service.js';
import { qs } from './helpers.js';

/** Generic audited CRUD router for simple admin-managed resources. */
export function crud(name: string, model: Model<any>, perm: string, schema: ZodTypeAny, opts: { slugFrom?: string; searchField?: string; sort?: Record<string, 1 | -1>; populate?: string; protectDelete?: (id: string) => Promise<string | null>; after?: () => void } = {}) {
  const r = Router(); const p = requirePermission(perm);
  const prep = async (b: any, id?: string) => {
    if (opts.slugFrom && b[opts.slugFrom]) { let slug = slugify(b[opts.slugFrom]); while (await model.exists({ slug, ...(id ? { _id: { $ne: id } } : {}) })) slug += '-' + randomToken(2); b.slug = slug; }
    return b;
  };
  r.get('/', p, wrap(async (req, res) => {
    const { page, limit, skip } = pageParams(qs(req), 200); const f: any = {};
    if (opts.searchField && req.query.q) f[opts.searchField] = new RegExp(String(req.query.q).slice(0, 50).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const [items, total] = await Promise.all([model.find(f).sort(opts.sort ?? { createdAt: -1 }).skip(skip).limit(limit).populate(opts.populate ?? '').lean(), model.countDocuments(f)]);
    res.json({ items, meta: pageMeta(total, page, limit) });
  }));
  r.get('/:id', p, wrap(async (req, res) => { const d = await model.findById(req.params.id).lean(); if (!d) throw notFound(`${name} not found`); res.json({ item: d }); }));
  r.post('/', p, validate({ body: schema }), wrap(async (req, res) => { const d = await model.create(await prep(req.body)); await audit(req, `${name}.create`, name, d._id); res.status(201).json({ item: d }); }));
  r.put('/:id', p, validate({ body: (schema as any).partial ? (schema as any).partial() : schema }), wrap(async (req, res) => { const d = await model.findByIdAndUpdate(req.params.id, { $set: await prep(req.body, req.params.id) }, { new: true, runValidators: true }); if (!d) throw notFound(`${name} not found`); await audit(req, `${name}.update`, name, d._id); res.json({ item: d }); }));
  r.delete('/:id', p, wrap(async (req, res) => { const block = opts.protectDelete ? await opts.protectDelete(req.params.id) : null; if (block) throw conflict(block); const d = await model.findByIdAndDelete(req.params.id); if (!d) throw notFound(`${name} not found`); await audit(req, `${name}.delete`, name, d._id); res.json({ ok: true }); }));
  return r;
}
