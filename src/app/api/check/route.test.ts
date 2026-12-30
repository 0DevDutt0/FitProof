import { inspect } from "node:util";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST } from "@/app/api/check/route";
import { apiErrorSchema, checkResultSchema } from "@/lib/schemas";
import { CHECKS_PER_DAY, closeDb, getDb } from "@/lib/store";
import { isGemini, sendAnswer, sendJson, startFakeModels } from "@/test/fake-models";

let mongo: MongoMemoryServer;
let models: Awaited<ReturnType<typeof startFakeModels>>;
let logged: unknown[];

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
});
afterAll(async () => {
  await closeDb();
  await mongo.stop();
});
beforeEach(async () => {
  models = await startFakeModels();
  models.respond = (res, request) => sendAnswer(res, request, answer);
  vi.stubEnv("MONGODB_URI", mongo.getUri());
  vi.stubEnv("IP_HASH_SECRET", "test-secret-that-is-at-least-32-chars");
  await (await getDb()).dropDatabase();
  logged = [];
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args) => {
      logged.push(...args);
    });
  }
});
afterEach(async () => {
  vi.restoreAllMocks();
  await models.stop();
});

const texts = {
  resume: "RESUME-MARKER Built APIs in Go",
  jobPost: "JOB-MARKER Must know Go and Rust",
};
const answer = JSON.stringify({
  mustHaves: [
    { jobQuote: "JOB-MARKER Must know Go", status: "covered", resumeQuote: "RESUME-MARKER Built APIs in Go" },
    { jobQuote: "Rust", status: "partial", resumeQuote: "Learning Rust" },
  ],
});

async function post(
  body: unknown = { ...texts, confirmed: true },
  headers: Record<string, string> = {},
) {
  const response = await POST(
    new Request("http://localhost/api/check", {
      method: "POST",
      headers: { "x-visitor-ip": "203.0.113.7", "x-visitor-country": "IN", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return { status: response.status, body: await response.json() };
}
async function expectError(
  response: ReturnType<typeof post>,
  status: number,
  code: string,
) {
  const { status: actual, body } = await response;
  expect({ status: actual, code: apiErrorSchema.parse(body).error.code }).toEqual({
    status,
    code,
  });
  return body.error.message as string;
}
async function savedDocuments() {
  const db = await getDb();
  const collections = await db.listCollections().toArray();
  const all = await Promise.all(
    collections.map(({ name }) => db.collection(name).find().toArray()),
  );
  return all.flat();
}

describe("a successful check", () => {
  test("returns the proven result and saves one run", async () => {
    const { status, body } = await post();
    expect(status).toBe(200);
    expect(checkResultSchema.parse(body).mustHaves.map((m) => m.status)).toEqual([
      "covered",
      "missing",
    ]);
    const runs = await (await getDb()).collection("runs").find().toArray();
    expect(runs).toHaveLength(1);
    expect(runs[0]?.counts).toEqual({ covered: 1, partial: 0, missing: 1 });
  });

  test("still returns the result when it cannot be saved", async () => {
    await (await getDb()).createCollection("runs", {
      validator: { never: { $exists: true } },
    });
    expect((await post()).status).toBe(200);
    expect(logged).not.toEqual([]);
  });
});

describe("invalid requests", () => {
  test.each([
    ["no resume", { ...texts, resume: " ", confirmed: true }, /resume/i],
    ["no job post", { ...texts, jobPost: "", confirmed: true }, /job post/i],
    ["long resume", { ...texts, resume: "a".repeat(12_001), confirmed: true }, /12,000/],
    ["long job post", { ...texts, jobPost: "a".repeat(8_001), confirmed: true }, /8,000/],
    ["box not ticked", { ...texts, confirmed: false }, /tick/i],
    ["not JSON", "RESUME-MARKER", /try again/i],
    ["not an object", "null", /try again/i],
  ])("%s: explains the problem without using a check", async (_, body, message) => {
    expect(await expectError(post(body), 400, "invalid_input")).toMatch(message);
    expect(models.requests).toHaveLength(0);
    expect(await savedDocuments()).toEqual([]);
  });
});

describe("limits", () => {
  test("stops a visitor after the daily number of checks", async () => {
    for (let i = 0; i < CHECKS_PER_DAY; i++) {
      expect((await post()).status).toBe(200);
    }
    await expectError(post(), 429, "visitor_limit");
    expect(models.requests).toHaveLength(CHECKS_PER_DAY);
    expect((await post(undefined, { "x-visitor-ip": "203.0.113.8" })).status).toBe(200);
  });

  test("says so when both free limits are reached", async () => {
    models.respond = (res) => sendJson(res, 429, { error: { message: "quota" } });
    expect(await expectError(post(), 503, "free_limit")).toMatch(/free/i);
  });
});

test("uses only Groq for a visitor in Germany", async () => {
  expect((await post(undefined, { "x-visitor-country": "DE" })).status).toBe(200);
  expect(models.requests.some(isGemini)).toBe(false);
});

describe("failures", () => {
  test("both models broken", async () => {
    models.respond = (res) => sendJson(res, 500, { error: { message: "no" } });
    await expectError(post(), 502, "model_failed");
  });

  test.each(["GROQ_API_KEY", "IP_HASH_SECRET"])(
    "a missing %s is named in the log but not shown to the visitor",
    async (key) => {
      vi.stubEnv(key, "");
      expect(await expectError(post(), 503, "unavailable")).not.toContain(key);
      expect(inspect(logged)).toContain(key);
    },
  );

  test("no database means no check, because the limit cannot be counted", async () => {
    await closeDb();
    vi.stubEnv("MONGODB_URI", "not-a-connection-string");
    await expectError(post(), 503, "unavailable");
    expect(models.requests).toHaveLength(0);
  });
});

describe("pasted text is never saved or logged", () => {
  test.each([
    ["success", undefined, (() => {}) as () => void],
    // Short, because JavaScript's own JSON errors quote only the first few letters.
    ["not JSON", "MARKER{", () => {}],
    ["too long", { ...texts, resume: "RESUME-MARKER".repeat(1_000), confirmed: true }, () => {}],
    ["error that repeats the text", undefined, () => {
      models.respond = (res, request) =>
        sendJson(res, 400, { error: { message: request.body } });
    }],
    ["unexpected error that repeats the text", undefined, () => {
      vi.spyOn(crypto, "randomUUID").mockImplementation(() => {
        throw new Error("RESUME-MARKER");
      });
    }],
    ["answer that is not JSON", undefined, () => {
      models.respond = (res, request) =>
        sendAnswer(res, request, "RESUME-MARKER JOB-MARKER");
    }],
  ])("%s", async (_, body, arrange) => {
    arrange();
    await post(body);
    const kept = inspect([await savedDocuments(), logged], { depth: 20 });
    expect(kept).not.toContain("MARKER");
    expect(kept).not.toContain("203.0.113.7");
  });
});
