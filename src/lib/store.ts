import { createHmac } from "node:crypto";
import { MongoClient, type Db } from "mongodb";
import { requireEnv, requireSecret } from "@/lib/env";
import type { CompletedCheck } from "@/lib/run-check";

export const CHECKS_PER_DAY = 10;
export const RUN_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1_000;

type Visit = { _id: string; count: number; expiresAt: Date };

// One client is shared by every request this server instance handles.
let connection: { client: MongoClient; ready: Promise<Db> } | undefined;

export function getDb(): Promise<Db> {
  if (!connection) {
    const client = new MongoClient(requireEnv("MONGODB_URI"), {
      maxPoolSize: 5,
      maxIdleTimeMS: 60_000,
      serverSelectionTimeoutMS: 5_000,
      connectTimeoutMS: 5_000,
      socketTimeoutMS: 5_000,
    });
    connection = { client, ready: prepare(client) };
    // Forget a failed connection, so the next request can try again.
    connection.ready.catch(closeDb);
  }
  return connection.ready;
}

async function prepare(client: MongoClient): Promise<Db> {
  const db = client.db("fitproof");
  // MongoDB deletes each counter once its expiresAt has passed.
  await db
    .collection("visits")
    .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  return db;
}

export async function closeDb(): Promise<void> {
  const client = connection?.client;
  connection = undefined;
  await client?.close();
}

/** Counts one check for this visitor. False means today's limit is used up. */
export async function countVisit(ip: string, now: Date): Promise<boolean> {
  const secret = requireSecret("IP_HASH_SECRET");
  // The day is part of the code, so visits can't be linked across days.
  const day = now.toISOString().slice(0, 10);
  const code = createHmac("sha256", secret).update(`${day} ${ip}`).digest("hex");

  const visits = (await getDb()).collection<Visit>("visits");
  const visit = await visits.findOneAndUpdate(
    { _id: `${day}:${code}` },
    {
      $inc: { count: 1 },
      $setOnInsert: { expiresAt: new Date(Date.parse(day) + DAY_MS) },
    },
    { upsert: true, returnDocument: "after" },
  );
  return visit !== null && visit.count <= CHECKS_PER_DAY;
}

/**
 * Saves counts and timings only. Quotes are pasted text, so they stay out.
 * MongoDB deletes each record once it is RUN_RETENTION_DAYS old. It does that
 * in the background, so a record can stay a little longer.
 */
export async function saveRun(
  { result, provider, calls }: CompletedCheck,
  totalMs: number,
  now: Date,
): Promise<void> {
  const counts = { covered: 0, partial: 0, missing: 0 };
  for (const { status } of result.mustHaves) counts[status]++;
  const runs = (await getDb()).collection("runs");
  // First, so nothing is saved that would never be deleted. It does nothing
  // when the index is there, and fails if one with another time limit is.
  await runs.createIndex(
    { createdAt: 1 },
    { expireAfterSeconds: (RUN_RETENTION_DAYS * DAY_MS) / 1_000 },
  );
  await runs.insertOne({ createdAt: now, provider, counts, calls, totalMs });
}
