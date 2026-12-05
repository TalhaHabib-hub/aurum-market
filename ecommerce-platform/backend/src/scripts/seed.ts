import { connectDb, disconnectDb } from '../config/db.js';
import { env } from '../config/env.js';
import { seedDatabase, DEMO_ACCOUNTS, DEMO_PASSWORD } from './seedData.js';

const reset = process.argv.includes('--reset');
await connectDb(env.mongoUri);
await seedDatabase({ reset, log: console.log });
console.log('\nDEMO ACCOUNTS (development only — never use in production)');
for (const a of DEMO_ACCOUNTS) console.log(`  ${a.role.padEnd(9)} ${a.email.padEnd(22)} password: ${DEMO_PASSWORD}`);
await disconnectDb();
