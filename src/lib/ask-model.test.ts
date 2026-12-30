import { describe, expect, test } from "vitest";
import {
  ModelFailedError,
  ProviderError,
  askModel,
  type Provider,
} from "@/lib/ask-model";
import type { ModelOutput } from "@/lib/schemas";

const prompt = { system: "s", user: "u" };
const good = JSON.stringify({
  mustHaves: [{ jobQuote: "Go", status: "covered", resumeQuote: "Go" }],
});
const wrongShape = JSON.stringify({ mustHaves: [{ skill: "Go" }] });

/** Asks a fake provider that plays back one reply per call. */
async function run(
  replies: (string | Error)[],
  check: (output: ModelOutput) => unknown = (output) => output,
) {
  let calls = 0;
  const provider: Provider = {
    name: "groq",
    async generate() {
      const reply = replies[calls++];
      if (reply === undefined) throw new Error("unexpected call");
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
  const result = await askModel(prompt, provider, check).catch(
    (error: unknown) => error,
  );
  return { result, calls };
}
const outcomes = (result: unknown) =>
  (result as { calls: { outcome: string }[] }).calls.map((call) => call.outcome);

describe("askModel", () => {
  test("uses the first valid answer", async () => {
    const { result, calls } = await run([good]);
    expect(result).toMatchObject({ result: JSON.parse(good), provider: "groq" });
    expect(calls).toBe(1);
  });

  test.each([
    ["wrong shape", wrongShape],
    ["not JSON", "Sure! Here you go"],
    ["cut off", good.slice(0, -5)],
    ["empty", ""],
  ])("asks once more when the answer is invalid: %s", async (_, bad) => {
    const { result, calls } = await run([bad, good]);
    expect(result).toMatchObject({ result: JSON.parse(good) });
    expect(calls).toBe(2);
    expect(outcomes(result)).toEqual(["invalid", "ok"]);
  });

  test("asks once more when nothing in the answer holds up", async () => {
    const { result } = await run([good.replaceAll("Go", "Cobol"), good], (output) =>
      output.mustHaves[0]?.jobQuote === "Go" ? "RESULT" : null,
    );
    expect(result).toMatchObject({ result: "RESULT" });
    expect(outcomes(result)).toEqual(["rejected", "ok"]);
  });

  test("gives up after two unusable answers", async () => {
    const { result, calls } = await run([wrongShape, wrongShape]);
    expect(result).toBeInstanceOf(ModelFailedError);
    expect(result).toMatchObject({ reason: "invalid" });
    expect(calls).toBe(2);
  });

  test("says so when well-formed answers did not hold up", async () => {
    const { result } = await run([good, good], () => null);
    expect(result).toBeInstanceOf(ModelFailedError);
    expect(result).toMatchObject({ reason: "rejected" });
  });

  test.each(["rate_limited", "timeout", "failed"] as const)(
    "does not ask again when the provider is %s",
    async (kind) => {
      const { result, calls } = await run([new ProviderError(kind)]);
      expect(result).toBeInstanceOf(ModelFailedError);
      expect(result).toMatchObject({ reason: kind });
      expect(calls).toBe(1);
    },
  );

  test("the last call gives the reason", async () => {
    const { result } = await run([wrongShape, new ProviderError("rate_limited")]);
    expect(result).toMatchObject({ reason: "rate_limited" });
    expect(outcomes(result)).toEqual(["invalid", "rate_limited"]);
  });

  test("reports how long each call took", async () => {
    const { result } = await run([good]);
    const [call] = (result as { calls: { ms: number }[] }).calls;
    expect(call?.ms).toBeGreaterThanOrEqual(0);
  });

  test("does not hide a bug as a provider failure", async () => {
    const { result } = await run([new TypeError("bug")]);
    expect(result).toBeInstanceOf(TypeError);
  });
});
