// Tests need a real MongoDB (atomic updates / unique indexes are part of what is being verified).
import mongoose from 'mongoose';
export default async function setup() {
  const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/ecommerce_test';
  try { await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 }); await mongoose.disconnect(); }
  catch { throw new Error(`MongoDB not reachable at ${uri}. Start one (docker compose up -d mongo) or set TEST_MONGODB_URI.`); }
}
