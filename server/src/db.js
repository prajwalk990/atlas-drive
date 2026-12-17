import { MongoClient, GridFSBucket } from "mongodb";

let client, db, bucket;

export async function connectDB() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is missing.");
  client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  db = client.db(process.env.DB_NAME || "atlas_cloud_drive");
  await db.command({ ping: 1 });
  bucket = new GridFSBucket(db, { bucketName: "drive" });
  await db.collection("folders").createIndex({ parentId: 1, name: 1 });
  await db.collection("shares").createIndex({ token: 1 }, { unique: true });
  console.log("Connected to MongoDB Atlas + GridFS");
}
export const getDB = () => {
  if (!db) throw new Error("Database not connected");
  return db;
};
export const getBucket = () => {
  if (!bucket) throw new Error("GridFS not initialized");
  return bucket;
};
export async function closeDB() { if (client) await client.close(); }
