import { Request } from 'express';
import { AuditLog } from '../models/index.js';
export async function audit(req: Request | null, action: string, entity: string, entityId: unknown, meta?: unknown, actor?: { id: string; role: string }) {
  try {
    const a = actor ?? (req?.user ? { id: req.user.id, role: req.user.role } : undefined);
    await AuditLog.create({ actor: a?.id, actorRole: a?.role, action, entity, entityId: entityId ? String(entityId) : undefined, meta, ip: req?.ip });
  } catch { /* audit must never break the request */ }
}
