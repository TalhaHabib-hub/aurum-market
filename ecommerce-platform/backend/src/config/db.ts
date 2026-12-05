import { setServers } from "node:dns";

setServers(["1.1.1.1", "1.0.0.1"]);
import mongoose from 'mongoose';
import { env } from './env.js';
export async function connectDb(uri = env.mongoUri) {
  mongoose.set('strictQuery', true);
  mongoose.set('strictQuery', true); // NoSQL-injection defence lives in noSqlSanitize middleware + zod validation (sanitizeFilter would break trusted internal operator queries)
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  return mongoose.connection;
}
export const disconnectDb = () => mongoose.disconnect();
