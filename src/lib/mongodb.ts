import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error("MONGODB_URI is not configured");

declare global {
  // eslint-disable-next-line no-var
  var investmentMongoClientPromise: Promise<MongoClient> | undefined;
}

const client = new MongoClient(uri);
const clientPromise = global.investmentMongoClientPromise ?? client.connect();
if (process.env.NODE_ENV !== "production") global.investmentMongoClientPromise = clientPromise;

export default clientPromise;
