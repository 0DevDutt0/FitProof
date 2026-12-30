import type { ServerResponse } from "node:http";
import { inspect } from "node:util";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST } from "@/app/api/check/route";
import { REQUEST_MAX_BYTES, apiErrorSchema, checkResultSchema } from "@/lib/schemas";
import { CHECKS_PER_DAY, closeDb, getDb } from "@/lib/store";
import { sendAnswer, sendJson, startFakeModels } from "@/test/fake-models";

const PROXY_SECRET = "test-proxy-secret-of-at-least-32-chars";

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
  models.respond = (res) => sendAnswer(res, answer);
  vi.stubEnv("MONGODB_URI", mongo.getUri());
  vi.stubEnv("IP_HASH_SECRET", "test-secret-that-is-at-least-32-chars");
  vi.stubEnv("PROXY_SECRET", PROXY_SECRET);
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

/** What arrives when our own page sends a check through our own proxy. */
const PAGE_HEADERS = {
  "content-type": "application/json",
  host: "localhost",
  origin: "http://localhost",
  "x-proxy-secret": PROXY_SECRET,
  "x-visitor-ip": "203.0.113.7",
};

/** Sends a check. A header set to undefined is left out. */
async function post(
  body: unknown = { ...texts, confirmed: true },
  headers: Record<string, string | undefined> = {},
) {
  const sent = new Headers();
  for (const [name, value] of Object.entries({ ...PAGE_HEADERS, ...headers })) {
    if (value !== undefined) sent.set(name, value);
  }
  const asIs = typeof body === "string" || body instanceof ReadableStream;
  const response = await POST(
    new Request("http://localhost/api/check", {
      method: "POST",
      headers: sent,
      body: asIs ? body : JSON.stringify(body),
      duplex: "half",
    } as RequestInit),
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
/** Refused requests must not use up a check, the AI quota or storage. */
async function expectNoCost() {
  expect(models.requests).toHaveLength(0);
  expect(await savedDocuments()).toEqual([]);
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

describe("requests that our page did not send", () => {
  test.each([
    ["another website", { origin: "https://evil.example" }],
    ["another website, sending plain text", {
      origin: "https://evil.example",
      "content-type": "text/plain",
    }],
    ["no Origin", { origin: undefined }],
    ["a hidden Origin", { origin: "null" }],
    ["an Origin that is no address", { origin: "%%%" }],
    ["a browser that says cross-site", { "sec-fetch-site": "cross-site" }],
  ])("%s: refused at no cost", async (_, headers) => {
    await expectError(post(undefined, headers), 403, "wrong_origin");
    await expectNoCost();
  });

  test.each(["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"])(
    "%s, which browsers send to any website: refused at no cost",
    async (type) => {
      await expectError(post(undefined, { "content-type": type }), 415, "invalid_input");
      await expectNoCost();
    },
  );
});

describe("the size of a request", () => {
  const tooBig = "RESUME-MARKER".padEnd(REQUEST_MAX_BYTES + 1, "x");

  test("too many bytes: refused at no cost", async () => {
    expect(await expectError(post(tooBig), 413, "invalid_input")).toMatch(/too long/i);
    await expectNoCost();
  });

  test("a stream that keeps coming is cut off at the limit", async () => {
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 10_000;
        controller.enqueue(new Uint8Array(10_000).fill(120));
        if (sent > 10 * REQUEST_MAX_BYTES) controller.close();
      },
    });
    await expectError(post(stream), 413, "invalid_input");
    expect(sent).toBeLessThan(REQUEST_MAX_BYTES + 50_000);
    await expectNoCost();
  });

  test("a connection that breaks halfway is explained", async () => {
    const broken = new ReadableStream({
      start: (controller) => controller.error(new Error("RESUME-MARKER")),
    });
    await expectError(post(broken), 400, "invalid_input");
    await expectNoCost();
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
    ["JSON that is cut off", '{"resume":"RESUME-MARKER', /try again/i],
    ["nothing", "", /try again/i],
    ["not an object", "null", /try again/i],
  ])("%s: explains the problem without using a check", async (_, body, message) => {
    expect(await expectError(post(body), 400, "invalid_input")).toMatch(message);
    await expectNoCost();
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

  test("says that FitProof is unavailable for now when Groq's free limit is reached", async () => {
    models.respond = (res) => sendJson(res, 429, { error: { message: "quota" } });
    expect(await expectError(post(), 503, "free_limit")).toBe(
      "FitProof is temporarily unavailable, because the free AI limit has been reached. Please try again in a few minutes, or tomorrow.",
    );
    expect(models.requests).toHaveLength(1);
  });
});

test("a made-up visitor address buys no extra checks", async () => {
  const fake = (n: number, secret?: string) =>
    post(undefined, { "x-proxy-secret": secret, "x-visitor-ip": `203.0.113.${n}` });
  for (let i = 0; i < CHECKS_PER_DAY; i++) expect((await fake(i)).status).toBe(200);
  await expectError(fake(100), 429, "visitor_limit");
  await expectError(fake(101, "a-wrong-secret-of-at-least-32-chars"), 429, "visitor_limit");
});

describe("an answer without must-haves", () => {
  const reply = (text: string) => {
    models.respond = (res) => sendAnswer(res, text);
  };

  test("is a result when the AI found none", async () => {
    reply('{"mustHaves":[]}');
    expect(await post()).toEqual({ status: 200, body: { mustHaves: [], rejected: 0 } });
  });

  test("is an error when the AI made them all up, and does not blame the job post", async () => {
    reply('{"mustHaves":[{"jobQuote":"Cobol","status":"missing","resumeQuote":null}]}');
    const message = await expectError(post(), 502, "model_failed");
    expect(message).toMatch(/^The AI listed requirements that are not in your job post/);
    expect(await (await getDb()).collection("runs").countDocuments()).toBe(0);
  });

  test.each(['{"mustHaves":"none"}', "None found.", ""])(
    "is an error when the answer is unusable: %j",
    async (text) => {
      reply(text);
      const message = await expectError(post(), 502, "model_failed");
      expect(message).toMatch(/^The AI service did not give a usable answer/);
    },
  );
});

describe("failures", () => {
  test.each([
    ["answers 500", (res: ServerResponse) => sendJson(res, 500, { error: { message: "no" } })],
    ["answers 503", (res: ServerResponse) => sendJson(res, 503, { error: { message: "no" } })],
    ["cannot be reached", (res: ServerResponse) => res.destroy()],
  ])("when Groq %s, FitProof is unavailable for now", async (_, respond) => {
    models.respond = respond;
    expect(await expectError(post(), 503, "unavailable")).toBe(
      "FitProof is temporarily unavailable, because the AI service is not responding. Please try again in a few minutes.",
    );
    expect(models.requests).toHaveLength(1);
    expect(await (await getDb()).collection("runs").countDocuments()).toBe(0);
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
    ["too many bytes", "RESUME-MARKER".repeat(100_000), () => {}],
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
      models.respond = (res) => sendAnswer(res, "RESUME-MARKER JOB-MARKER");
    }],
  ])("%s", async (_, body, arrange) => {
    arrange();
    await post(body);
    const kept = inspect([await savedDocuments(), logged], { depth: 20 });
    expect(kept).not.toContain("MARKER");
    expect(kept).not.toContain("203.0.113.7");
    expect(kept).not.toContain(PROXY_SECRET);
  });
});
