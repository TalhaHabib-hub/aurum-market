import http from 'node:http';
import { env, assertProductionConfig } from './config/env.js';
import { connectDb } from './config/db.js';
import { createApp } from './app.js';
import { initSocket } from './services/realtime.js';
import { startJobs } from './jobs/index.js';
import { ensureSystemRoles } from './scripts/bootstrap.js';

async function main() {
  assertProductionConfig();
  await connectDb(env.mongoUri);
  await ensureSystemRoles();
  const server = http.createServer(createApp());
  initSocket(server); const stop = startJobs();
  server.listen(env.port, () => console.log(`API listening on :${env.port}  docs: /api/docs`));
  const shutdown = () => { stop(); server.close(() => process.exit(0)); setTimeout(() => process.exit(1), 8000).unref(); };
  process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
}
main().catch((e) => { console.error(e); process.exit(1); });
