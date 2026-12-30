import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ProviderError } from "@/lib/ask-model";
import { createGroq } from "@/lib/providers";
import { sendAnswer, sendJson, startFakeModels } from "@/test/fake-models";

let models: Awaited<ReturnType<typeof startFakeModels>>;
beforeEach(async () => {
  models = await startFakeModels();
});
afterEach(() => models.stop());

const prompt = { system: "SYSTEM-TEXT", user: "PASTED-TEXT" };
const call = (ms = 5_000) => createGroq().generate(prompt, AbortSignal.timeout(ms));

test("names a missing GROQ_API_KEY", () => {
  vi.stubEnv("GROQ_API_KEY", "");
  expect(() => createGroq()).toThrow("GROQ_API_KEY");
});

test("sends pasted text to Groq and nowhere else, even with an old Gemini key", async () => {
  vi.stubEnv("GROQ_BASE_URL", undefined);
  vi.stubEnv("GEMINI_API_KEY", "old-gemini-key");
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(String(url));
    return new Response("{}", { status: 503 });
  });
  await expect(call()).rejects.toMatchObject({ kind: "failed" });
  vi.unstubAllGlobals();
  expect(asked).toEqual(["https://api.groq.com/openai/v1/chat/completions"]);
});

describe("Groq request", () => {
  test("sends the prompt and schema, and returns the text", async () => {
    models.respond = (res) => sendAnswer(res, "ANSWER");
    expect(await call()).toBe("ANSWER");

    const [request] = models.requests;
    expect(request?.headers.authorization).toBe("Bearer test-groq-key");
    const body = JSON.parse(request!.body);
    expect(body.model).toBe("openai/gpt-oss-120b");
    expect(body.messages).toEqual([
      { role: "system", content: "SYSTEM-TEXT" },
      { role: "user", content: "PASTED-TEXT" },
    ]);
    expect(body.max_completion_tokens).toBeGreaterThan(1024);
    expect(body.response_format).toMatchObject({
      type: "json_schema",
      json_schema: { strict: true },
    });
    expectPlainSchema(body.response_format.json_schema.schema);
  });
});

/** Strict mode needs every field required and no extra ones. */
function expectPlainSchema(schema: {
  properties: { mustHaves: { items: Record<string, unknown> } };
}) {
  expect(schema.properties.mustHaves.items).toMatchObject({
    required: ["jobQuote", "status", "resumeQuote"],
    additionalProperties: false,
  });
  expect(JSON.stringify(schema)).not.toMatch(/minLength|maxItems|\$schema/);
}

describe("Groq failures", () => {
  test.each([
    [429, "rate_limited"],
    [500, "failed"],
    [503, "failed"],
    [401, "failed"],
  ])("status %i is %s, with no hidden retries", async (status, kind) => {
    models.respond = (res) => sendJson(res, status, { error: { message: "no" } });
    await expect(call()).rejects.toMatchObject({ kind });
    expect(models.requests).toHaveLength(1);
  });

  test("a server that never answers is a timeout", async () => {
    models.respond = () => {};
    await expect(call(100)).rejects.toMatchObject({ kind: "timeout" });
  });

  test("a server that stops halfway through is a timeout", async () => {
    models.respond = (res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.write('{"choi');
    };
    await expect(call(100)).rejects.toMatchObject({ kind: "timeout" });
  });

  test("an unreachable server is a failure", async () => {
    models.respond = (res) => res.destroy();
    await expect(call()).rejects.toMatchObject({ kind: "failed" });
  });

  test("a reply without text is empty, so it counts as invalid", async () => {
    models.respond = (res) => sendJson(res, 200, { choices: [] });
    expect(await call()).toBe("");
  });

  test("the error never repeats the pasted text", async () => {
    models.respond = (res, request) =>
      sendJson(res, 400, { error: { message: `Bad input: ${request.body}` } });
    const error = await call().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(inspect(error, { depth: 10, showHidden: true })).not.toContain(
      "PASTED-TEXT",
    );
  });
});
