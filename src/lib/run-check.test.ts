import { afterEach, beforeEach, expect, test } from "vitest";
import { runCheck } from "@/lib/run-check";
import { isGemini, sendAnswer, sendJson, startFakeModels } from "@/test/fake-models";

let models: Awaited<ReturnType<typeof startFakeModels>>;
beforeEach(async () => {
  models = await startFakeModels();
});
afterEach(() => models.stop());

const texts = {
  resume: "Jane, jane@example.com\nBuilt APIs in Go",
  jobPost: "Must know Go and Rust. Mail hr@example.com",
};
const answer = JSON.stringify({
  mustHaves: [
    { jobQuote: "Go", status: "covered", resumeQuote: "Built APIs in Go" },
    { jobQuote: "Rust", status: "covered", resumeQuote: "Built APIs in Rust" },
    { jobQuote: "Cobol", status: "missing", resumeQuote: null },
  ],
});

test("returns only what the pasted text proves", async () => {
  models.respond = (res, request) => sendAnswer(res, request, answer);
  const check = await runCheck(texts, { geminiAllowed: true });
  expect(check.result.mustHaves).toEqual([
    { jobQuote: "Go", status: "covered", resumeQuote: "Built APIs in Go" },
    { jobQuote: "Rust", status: "missing", resumeQuote: null },
  ]);
  expect(check.provider).toBe("gemini");
  expect(check.calls).toHaveLength(1);
});

test("sends no contact details to the model", async () => {
  models.respond = (res, request) => sendAnswer(res, request, answer);
  await runCheck(texts, { geminiAllowed: true });
  expect(models.requests[0]?.body).toContain("Built APIs in Go");
  expect(models.requests[0]?.body).not.toContain("example.com");
});

test("falls back to Groq when Gemini's free limit is reached", async () => {
  models.respond = (res, request) =>
    isGemini(request)
      ? sendJson(res, 429, { error: { message: "quota" } })
      : sendAnswer(res, request, answer);
  const check = await runCheck(texts, { geminiAllowed: true });
  expect(check.provider).toBe("groq");
});

test("never calls Gemini where it is not allowed", async () => {
  models.respond = (res, request) => sendAnswer(res, request, answer);
  await runCheck(texts, { geminiAllowed: false });
  expect(models.requests.some(isGemini)).toBe(false);
  expect(models.requests).toHaveLength(1);
});
