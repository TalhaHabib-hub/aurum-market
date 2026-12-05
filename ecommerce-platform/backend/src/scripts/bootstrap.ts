import { Role, DEFAULT_ROLE_PERMISSIONS } from '../models/index.js';
/** Creates the built-in roles if missing (never overwrites admin edits). Safe to run on every boot. */
export async function ensureSystemRoles() {
  for (const [name, permissions] of Object.entries(DEFAULT_ROLE_PERMISSIONS)) await Role.updateOne({ name }, { $setOnInsert: { name, permissions, isSystem: true, description: `Built-in ${name} role` } }, { upsert: true });
}
