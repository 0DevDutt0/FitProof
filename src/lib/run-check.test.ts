import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { ModelFailedError } from "@/lib/ask-model";
import { runCheck } from "@/lib/run-check";
import { sendAnswer, sendJson, startFakeModels } from "@/test/fake-models";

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
  models.respond = (res) => sendAnswer(res, answer);
  const check = await runCheck(texts);
  expect(check.result.mustHaves).toEqual([
    { jobQuote: "Go", status: "covered", resumeQuote: "Built APIs in Go" },
    { jobQuote: "Rust", status: "missing", resumeQuote: null },
  ]);
  expect(check.result.rejected).toBe(1); // Cobol
  expect(check.provider).toBe("groq");
  expect(check.calls).toHaveLength(1);
});

describe("an answer without any must-haves that are in the job post", () => {
  const madeUp = JSON.stringify({
    mustHaves: [{ jobQuote: "Cobol", status: "missing", resumeQuote: null }],
  });

  test("is a normal result when the model says there are none", async () => {
    models.respond = (res) => sendAnswer(res, '{"mustHaves":[]}');
    const check = await runCheck(texts);
    expect(check.result).toEqual({ mustHaves: [], rejected: 0 });
    expect(check.calls).toHaveLength(1);
  });

  test("is asked for again when the model made them all up", async () => {
    models.respond = (res) =>
      sendAnswer(res, models.requests.length === 1 ? madeUp : answer);
    const check = await runCheck(texts);
    expect(check.result.mustHaves).toHaveLength(2);
    expect(check.calls.map((call) => call.outcome)).toEqual(["rejected", "ok"]);
  });

  test("is a failure when the model makes them all up twice", async () => {
    models.respond = (res) => sendAnswer(res, madeUp);
    const error = await runCheck(texts).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ModelFailedError);
    expect(error).toMatchObject({ reason: "rejected" });
    expect(models.requests).toHaveLength(2);
  });
});

test("sends no contact details to the model", async () => {
  models.respond = (res) => sendAnswer(res, answer);
  await runCheck(texts);
  expect(models.requests[0]?.body).toContain("Built APIs in Go");
  expect(models.requests[0]?.body).not.toContain("example.com");
});

test.each([429, 500, 503])(
  "stops when Groq answers %i, instead of trying again or elsewhere",
  async (status) => {
    models.respond = (res) => sendJson(res, status, { error: { message: "no" } });
    await expect(runCheck(texts)).rejects.toBeInstanceOf(ModelFailedError);
    expect(models.requests).toHaveLength(1);
  },
);
