import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { CHECKS_PER_DAY, closeDb, countVisit, getDb, saveRun } from "@/lib/store";

let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  vi.stubEnv("MONGODB_URI", mongo.getUri());
  vi.stubEnv("IP_HASH_SECRET", "test-secret-that-is-at-least-32-chars");
});
afterAll(async () => {
  await closeDb();
  await mongo.stop();
  vi.unstubAllEnvs();
});
beforeEach(async () => {
  const db = await getDb();
  await db.collection("visits").deleteMany({});
  await db.collection("runs").deleteMany({});
});

const noon = new Date("2027-01-05T12:00:00Z");

describe("countVisit", () => {
  test("allows the daily number of checks, then refuses", async () => {
    const results = [];
    for (let i = 0; i <= CHECKS_PER_DAY; i++) {
      results.push(await countVisit("203.0.113.7", noon));
    }
    expect(CHECKS_PER_DAY).toBe(10);
    expect(results).toEqual([...Array(CHECKS_PER_DAY).fill(true), false]);
  });

  test("lets no extra check through when many arrive at once", async () => {
    const results = await Promise.all(
      Array.from({ length: 30 }, () => countVisit("203.0.113.7", noon)),
    );
    expect(results.filter(Boolean)).toHaveLength(CHECKS_PER_DAY);
  });

  test("counts visitors separately", async () => {
    for (let i = 0; i < CHECKS_PER_DAY; i++) await countVisit("203.0.113.7", noon);
    expect(await countVisit("203.0.113.8", noon)).toBe(true);
  });

  test("starts again the next day", async () => {
    for (let i = 0; i < CHECKS_PER_DAY; i++) await countVisit("203.0.113.7", noon);
    const nextDay = new Date("2027-01-06T00:00:01Z");
    expect(await countVisit("203.0.113.7", nextDay)).toBe(true);
  });

  test("stores no IP address, and a different code each day", async () => {
    await countVisit("203.0.113.7", noon);
    await countVisit("203.0.113.7", new Date("2027-01-06T12:00:00Z"));
    const visits = await (await getDb()).collection("visits").find().toArray();
    expect(visits).toHaveLength(2);
    expect(JSON.stringify(visits)).not.toContain("203.0.113.7");
    const codes = visits.map((v) => String(v._id).split(":")[1]);
    expect(codes[0]).not.toBe(codes[1]);
  });

  test("MongoDB deletes each counter when the day ends", async () => {
    await countVisit("203.0.113.7", noon);
    const visits = (await getDb()).collection("visits");
    expect((await visits.findOne())?.expiresAt).toEqual(
      new Date("2027-01-06T00:00:00Z"),
    );
    expect(await visits.indexes()).toContainEqual(
      expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
    );
  });

  test.each(["", "too-short"])("refuses a weak secret: %j", async (secret) => {
    vi.stubEnv("IP_HASH_SECRET", secret);
    await expect(countVisit("203.0.113.7", noon)).rejects.toThrow("IP_HASH_SECRET");
    vi.stubEnv("IP_HASH_SECRET", "test-secret-that-is-at-least-32-chars");
  });
});

test("saveRun stores counts and timings and nothing else", async () => {
  await saveRun(
    {
      result: {
        mustHaves: [
          { jobQuote: "JOB-TEXT", status: "covered", resumeQuote: "RESUME-TEXT" },
          { jobQuote: "JOB-TEXT", status: "missing", resumeQuote: null },
        ],
      },
      provider: "gemini",
      calls: [{ provider: "gemini", ms: 900, outcome: "ok" }],
    },
    1_000,
    noon,
  );
  const runs = await (await getDb()).collection("runs").find().toArray();
  expect(runs).toEqual([
    {
      _id: expect.anything(),
      createdAt: noon,
      provider: "gemini",
      counts: { covered: 1, partial: 0, missing: 1 },
      calls: [{ provider: "gemini", ms: 900, outcome: "ok" }],
      totalMs: 1_000,
    },
  ]);
});
