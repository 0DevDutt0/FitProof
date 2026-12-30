import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ProviderError } from "@/lib/ask-model";
import { modelChain } from "@/lib/providers";
import { sendAnswer, sendJson, startFakeModels } from "@/test/fake-models";

let models: Awaited<ReturnType<typeof startFakeModels>>;
beforeEach(async () => {
  models = await startFakeModels();
});
afterEach(() => models.stop());

const prompt = { system: "SYSTEM-TEXT", user: "PASTED-TEXT" };
const provider = (name: "gemini" | "groq") =>
  modelChain({ geminiAllowed: true }).find((p) => p.name === name)!;
const call = (name: "gemini" | "groq", ms = 5_000) =>
  provider(name).generate(prompt, AbortSignal.timeout(ms));

describe("modelChain", () => {
  const names = (geminiAllowed: boolean) =>
    modelChain({ geminiAllowed }).map((p) => p.name);

  test("tries Gemini twice, then Groq", () => {
    expect(names(true)).toEqual(["gemini", "gemini", "groq"]);
  });

  test("uses only Groq where Gemini's free tier is not allowed", () => {
    expect(names(false)).toEqual(["groq", "groq"]);
  });

  test("repeats the same provider object, so a failed one is skipped", () => {
    const [first, second] = modelChain({ geminiAllowed: true });
    expect(first).toBe(second);
  });

  test.each(["GEMINI_API_KEY", "GROQ_API_KEY"])("names a missing %s", (key) => {
    vi.stubEnv(key, "");
    expect(() => modelChain({ geminiAllowed: true })).toThrow(key);
  });
});

describe("Gemini request", () => {
  test("sends the prompt and schema, and returns the text", async () => {
    models.respond = (res, request) => sendAnswer(res, request, "ANSWER");
    expect(await call("gemini")).toBe("ANSWER");

    const [request] = models.requests;
    expect(request?.url).toContain("gemini-3.5-flash-lite:generateContent");
    expect(request?.headers["x-goog-api-key"]).toBe("test-gemini-key");
    const body = JSON.parse(request!.body);
    expect(JSON.stringify(body.systemInstruction)).toContain("SYSTEM-TEXT");
    expect(JSON.stringify(body.systemInstruction)).not.toContain("PASTED-TEXT");
    expect(JSON.stringify(body.contents)).toContain("PASTED-TEXT");
    expect(body.generationConfig).toMatchObject({
      responseMimeType: "application/json",
      thinkingConfig: { thinkingLevel: "MINIMAL" },
    });
    expectPlainSchema(body.generationConfig.responseJsonSchema);
  });
});

describe("Groq request", () => {
  test("sends the prompt and schema, and returns the text", async () => {
    models.respond = (res, request) => sendAnswer(res, request, "ANSWER");
    expect(await call("groq")).toBe("ANSWER");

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

describe.each(["gemini", "groq"] as const)("%s failures", (name) => {
  test.each([
    [429, "rate_limited"],
    [500, "failed"],
    [503, "failed"],
    [401, "failed"],
  ])("status %i is %s, with no hidden retries", async (status, kind) => {
    models.respond = (res) => sendJson(res, status, { error: { message: "no" } });
    await expect(call(name)).rejects.toMatchObject({ kind });
    expect(models.requests).toHaveLength(1);
  });

  test("a server that never answers is a timeout", async () => {
    models.respond = () => {};
    await expect(call(name, 100)).rejects.toMatchObject({ kind: "timeout" });
  });

  test("a server that stops halfway through is a timeout", async () => {
    models.respond = (res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.write('{"cand');
    };
    await expect(call(name, 100)).rejects.toMatchObject({ kind: "timeout" });
  });

  test("an unreachable server is a failure", async () => {
    models.respond = (res) => res.destroy();
    await expect(call(name)).rejects.toMatchObject({ kind: "failed" });
  });

  test("a reply without text is empty, so it counts as invalid", async () => {
    models.respond = (res) =>
      sendJson(res, 200, name === "gemini" ? { candidates: [] } : { choices: [] });
    expect(await call(name)).toBe("");
  });

  test("the error never repeats the pasted text", async () => {
    models.respond = (res, request) =>
      sendJson(res, 400, { error: { message: `Bad input: ${request.body}` } });
    const error = await call(name).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(inspect(error, { depth: 10, showHidden: true })).not.toContain(
      "PASTED-TEXT",
    );
  });
});
