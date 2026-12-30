import type { Prompt } from "@/lib/prompt";
import { modelOutputSchema, type ModelOutput } from "@/lib/schemas";

// 24 seconds in the worst case. Netlify allows 60.
const MAX_CALLS = 2;
export const CALL_TIMEOUT_MS = 12_000;

export type ProviderName = "groq";
type FailureKind = "rate_limited" | "timeout" | "failed";

export type ModelCall = {
  provider: ProviderName;
  ms: number;
  /** Invalid: the wrong shape. Rejected: nothing it lists is in the job post. */
  outcome: "ok" | "invalid" | "rejected" | FailureKind;
};

export interface Provider {
  name: ProviderName;
  /** Returns the model's raw text, or throws a ProviderError. */
  generate(prompt: Prompt, signal: AbortSignal): Promise<string>;
}

/**
 * Says only what kind of failure it was. SDK errors can repeat the pasted
 * text, so they must not be attached here or logged.
 */
export class ProviderError extends Error {
  constructor(readonly kind: FailureKind) {
    super(`Model provider error: ${kind}`);
    this.name = "ProviderError";
  }
}

/** There is no result. `reason` is what went wrong with the last call. */
export class ModelFailedError extends Error {
  constructor(
    readonly reason: Exclude<ModelCall["outcome"], "ok">,
    readonly calls: ModelCall[],
  ) {
    super(`No usable answer: ${reason}`);
    this.name = "ModelFailedError";
  }
}

/**
 * Asks the provider, and once more if the answer is unusable. `check` turns a
 * well-formed answer into the result, or null if nothing in it holds up. If the
 * provider fails outright, this stops: there is no other one to try.
 */
export async function askModel<Result>(
  prompt: Prompt,
  provider: Provider,
  check: (output: ModelOutput) => Result | null,
): Promise<{ result: Result; provider: ProviderName; calls: ModelCall[] }> {
  const calls: ModelCall[] = [];
  let reason: ModelFailedError["reason"] = "invalid";

  while (calls.length < MAX_CALLS) {
    const startedAt = performance.now();
    const record = (outcome: ModelCall["outcome"]) =>
      calls.push({
        provider: provider.name,
        ms: Math.round(performance.now() - startedAt),
        outcome,
      });

    try {
      const signal = AbortSignal.timeout(CALL_TIMEOUT_MS);
      const output = parseOutput(await provider.generate(prompt, signal));
      const result = output && check(output);
      if (result !== null) {
        record("ok");
        return { result, provider: provider.name, calls };
      }
      reason = output ? "rejected" : "invalid";
      record(reason);
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      record(error.kind);
      throw new ModelFailedError(error.kind, calls);
    }
  }
  throw new ModelFailedError(reason, calls);
}

function parseOutput(text: string): ModelOutput | null {
  try {
    return modelOutputSchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null; // Not JSON
  }
}
