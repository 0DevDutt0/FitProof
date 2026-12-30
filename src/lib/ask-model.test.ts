import { describe, expect, test } from "vitest";
import {
  AllModelsFailedError,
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

/** A provider that plays back one reply per call and counts its calls. */
function fake(name: Provider["name"], ...replies: (string | Error)[]) {
  let calls = 0;
  const provider: Provider = {
    name,
    async generate() {
      const reply = replies[calls++];
      if (reply === undefined) throw new Error(`unexpected call to ${name}`);
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
  return { provider, calls: () => calls };
}

async function run(
  gemini: ReturnType<typeof fake>,
  groq: ReturnType<typeof fake>,
  check: (output: ModelOutput) => unknown = (output) => output,
) {
  const chain = [gemini.provider, gemini.provider, groq.provider];
  const result = await askModel(prompt, chain, check).catch(
    (error: unknown) => error,
  );
  return { result, calls: [gemini.calls(), groq.calls()] };
}
const outcomes = (result: unknown) =>
  (result as { calls: { provider: string; outcome: string }[] }).calls.map(
    (call) => `${call.provider}:${call.outcome}`,
  );

describe("askModel", () => {
  test("uses the first valid answer", async () => {
    const { result, calls } = await run(fake("gemini", good), fake("groq"));
    expect(result).toMatchObject({ result: JSON.parse(good), provider: "gemini" });
    expect(calls).toEqual([1, 0]);
  });

  test.each([
    ["wrong shape", wrongShape],
    ["not JSON", "Sure! Here you go"],
    ["cut off", good.slice(0, -5)],
    ["empty", ""],
  ])("retries once when the answer is invalid: %s", async (_, bad) => {
    const { result, calls } = await run(fake("gemini", bad, good), fake("groq"));
    expect(result).toMatchObject({ provider: "gemini" });
    expect(calls).toEqual([2, 0]);
  });

  test("uses the fallback after two invalid answers", async () => {
    const { result, calls } = await run(
      fake("gemini", wrongShape, wrongShape),
      fake("groq", good),
    );
    expect(result).toMatchObject({ provider: "groq" });
    expect(calls).toEqual([2, 1]);
    expect(outcomes(result)).toEqual([
      "gemini:invalid",
      "gemini:invalid",
      "groq:ok",
    ]);
  });

  test.each(["rate_limited", "timeout", "failed"] as const)(
    "goes straight to the fallback when the first provider is %s",
    async (kind) => {
      const { result, calls } = await run(
        fake("gemini", new ProviderError(kind)),
        fake("groq", good),
      );
      expect(calls).toEqual([1, 1]);
      expect(outcomes(result)).toEqual([`gemini:${kind}`, "groq:ok"]);
    },
  );

  test("asks again when nothing in the answer holds up", async () => {
    const madeUp = good.replaceAll("Go", "Cobol");
    const { result, calls } = await run(
      fake("gemini", madeUp, good),
      fake("groq"),
      (output) => (output.mustHaves[0]?.jobQuote === "Go" ? "RESULT" : null),
    );
    expect(result).toMatchObject({ result: "RESULT", provider: "gemini" });
    expect(calls).toEqual([2, 0]);
    expect(outcomes(result)).toEqual(["gemini:rejected", "gemini:ok"]);
  });

  test("says so when well-formed answers did not hold up", async () => {
    const { result } = await run(
      fake("gemini", good, wrongShape),
      fake("groq", good),
      () => null,
    );
    expect(result).toBeInstanceOf(AllModelsFailedError);
    expect(result).toMatchObject({ freeLimitReached: false, quotesRejected: true });
    expect(outcomes(result)).toEqual(["gemini:rejected", "gemini:invalid", "groq:rejected"]);
  });

  test("reports how long each call took", async () => {
    const { result } = await run(fake("gemini", good), fake("groq"));
    const [call] = (result as { calls: { ms: number }[] }).calls;
    expect(call?.ms).toBeGreaterThanOrEqual(0);
  });

  test("says a free limit was reached when any provider was rate limited", async () => {
    const { result } = await run(
      fake("gemini", new ProviderError("rate_limited")),
      fake("groq", new ProviderError("timeout")),
    );
    expect(result).toBeInstanceOf(AllModelsFailedError);
    expect(result).toMatchObject({ freeLimitReached: true });
    expect(outcomes(result)).toEqual(["gemini:rate_limited", "groq:timeout"]);
  });

  test("fails without blaming the free limit otherwise", async () => {
    const { result } = await run(
      fake("gemini", wrongShape, wrongShape),
      fake("groq", wrongShape),
    );
    expect(result).toBeInstanceOf(AllModelsFailedError);
    expect(result).toMatchObject({ freeLimitReached: false, quotesRejected: false });
  });

  test("does not hide a bug as a provider failure", async () => {
    const { result } = await run(
      fake("gemini", new TypeError("bug")),
      fake("groq", good),
    );
    expect(result).toBeInstanceOf(TypeError);
  });
});
