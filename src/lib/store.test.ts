import { MongoMemoryServer } from "mongodb-memory-server";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { StorageNote } from "@/components/storage-note";
import type { CompletedCheck } from "@/lib/run-check";
import {
  CHECKS_PER_DAY,
  RUN_RETENTION_DAYS,
  closeDb,
  countVisit,
  getDb,
  saveRun,
} from "@/lib/store";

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
  await db.collection("runs").drop();
});

// Far in the future, so MongoDB does not delete a counter during a test.
const noon = new Date("2099-01-05T12:00:00Z");

/** What the page tells visitors about storage, without the HTML. */
const pageSays = renderToStaticMarkup(createElement(StorageNote))
  .replace(/<[^>]+>/g, " ")
  .replace(/\s+/g, " ");

/**
 * Compares a saved document with the page. `phrases` has one for each field, so
 * saving a new field fails here until the page mentions it too.
 */
function expectDisclosed(saved: object | null, phrases: Record<string, string>) {
  expect(Object.keys(saved ?? {}).sort()).toEqual(Object.keys(phrases).sort());
  for (const phrase of Object.values(phrases)) expect(pageSays).toContain(phrase);
}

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
    const nextDay = new Date("2099-01-06T00:00:01Z");
    expect(await countVisit("203.0.113.7", nextDay)).toBe(true);
  });

  test("stores no IP address, and a different code each day", async () => {
    await countVisit("203.0.113.7", noon);
    await countVisit("203.0.113.7", new Date("2099-01-06T12:00:00Z"));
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
      new Date("2099-01-06T00:00:00Z"),
    );
    expect(await visits.indexes()).toContainEqual(
      expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
    );
  });

  test("the page tells visitors about everything in a counter", async () => {
    await countVisit("203.0.113.7", noon);
    expectDisclosed(await (await getDb()).collection("visits").findOne(), {
      _id: "a code made from your IP address, the date and a secret key",
      count: "How many checks you have used today",
      expiresAt: "deleted soon after midnight UTC",
    });
    expect(pageSays).toContain("pseudonymous, not anonymous");
  });

  test.each(["", "too-short"])("refuses a weak secret: %j", async (secret) => {
    vi.stubEnv("IP_HASH_SECRET", secret);
    await expect(countVisit("203.0.113.7", noon)).rejects.toThrow("IP_HASH_SECRET");
    vi.stubEnv("IP_HASH_SECRET", "test-secret-that-is-at-least-32-chars");
  });
});

describe("saveRun", () => {
  const DAY_MS = 24 * 60 * 60 * 1_000;
  const now = new Date();
  const check: CompletedCheck = {
    result: {
      mustHaves: [
        { jobQuote: "JOB-TEXT", status: "covered", resumeQuote: "RESUME-TEXT" },
        { jobQuote: "JOB-TEXT", status: "missing", resumeQuote: null },
      ],
      rejected: 0,
    },
    provider: "gemini",
    calls: [{ provider: "gemini", ms: 900, outcome: "ok" }],
  };
  const getRuns = async () => (await getDb()).collection("runs");

  test("stores counts and timings and nothing else", async () => {
    await saveRun(check, 1_000, now);
    expect(await (await getRuns()).find().toArray()).toEqual([
      {
        _id: expect.anything(),
        createdAt: now,
        provider: "gemini",
        counts: { covered: 1, partial: 0, missing: 1 },
        calls: [{ provider: "gemini", ms: 900, outcome: "ok" }],
        totalMs: 1_000,
      },
    ]);
  });

  test("the page tells visitors about everything in a record", async () => {
    await saveRun(check, 1_000, now);
    const runs = await getRuns();
    expectDisclosed(await runs.findOne({}, { projection: { _id: 0 } }), {
      createdAt: "The date and time",
      provider: "which AI service answered",
      counts: "how many must-haves were covered, partly covered or missing",
      calls: "for each call to an AI service: which one, how long it took and whether it worked",
      totalMs: "how long the check took",
    });
    expect(pageSays).toContain(`deleted after about ${RUN_RETENTION_DAYS} days`);
  });

  test("tells MongoDB to delete each record after 30 days", async () => {
    await saveRun(check, 1_000, now);
    expect(RUN_RETENTION_DAYS).toBe(30);
    expect(await (await getRuns()).indexes()).toContainEqual(
      expect.objectContaining({
        key: { createdAt: 1 },
        expireAfterSeconds: 30 * 24 * 60 * 60,
      }),
    );
  });

  test("MongoDB deletes a record past 30 days and keeps a newer one", async () => {
    const admin = (await getDb()).admin();
    await admin.command({ setParameter: 1, ttlMonitorSleepSecs: 1 });
    await saveRun(check, 31, new Date(now.getTime() - 31 * DAY_MS));
    await saveRun(check, 29, new Date(now.getTime() - 29 * DAY_MS));
    const runs = await getRuns();
    await expect
      .poll(async () => (await runs.find().toArray()).map((run) => run.totalMs), {
        timeout: 10_000,
      })
      .toEqual([29]);
    await admin.command({ setParameter: 1, ttlMonitorSleepSecs: 60 });
  }, 15_000);

  test("keeps the records that were there before the time limit", async () => {
    const runs = await getRuns();
    await runs.insertOne({ createdAt: new Date(now.getTime() - DAY_MS), provider: "groq" });
    await Promise.all([saveRun(check, 1, now), saveRun(check, 2, now)]);
    expect(await runs.countDocuments()).toBe(3);
  });

  test("saves nothing when the record could never be deleted", async () => {
    const runs = await getRuns();
    await runs.createIndex({ createdAt: 1 }); // The same index without a time limit.
    await expect(saveRun(check, 1_000, now)).rejects.toThrow();
    expect(await runs.countDocuments()).toBe(0);
  });
});
