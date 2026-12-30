import type { Prompt } from "@/lib/prompt";
import { modelOutputSchema, type ModelOutput } from "@/lib/schemas";

// Three calls at most, so 36 seconds in the worst case. Netlify allows 60.
export const CALL_TIMEOUT_MS = 12_000;

export type ProviderName = "gemini" | "groq";
type FailureKind = "rate_limited" | "timeout" | "failed";

export type ModelCall = {
  provider: ProviderName;
  ms: number;
  outcome: "ok" | "invalid" | FailureKind;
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

export class AllModelsFailedError extends Error {
  readonly freeLimitReached: boolean;

  constructor(readonly calls: ModelCall[]) {
    super("Every model call failed");
    this.name = "AllModelsFailedError";
    this.freeLimitReached = calls.some((c) => c.outcome === "rate_limited");
  }
}

/**
 * Tries each provider in `chain` until one gives a valid answer. List a
 * provider twice to retry it after an invalid answer. If a provider fails
 * outright, its remaining turns are skipped.
 */
export async function askModel(
  prompt: Prompt,
  chain: Provider[],
): Promise<{ output: ModelOutput; provider: ProviderName; calls: ModelCall[] }> {
  const calls: ModelCall[] = [];
  const down = new Set<Provider>();

  for (const provider of chain) {
    if (down.has(provider)) continue;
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
      record(output ? "ok" : "invalid");
      if (output) return { output, provider: provider.name, calls };
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      record(error.kind);
      down.add(provider);
    }
  }
  throw new AllModelsFailedError(calls);
}

function parseOutput(text: string): ModelOutput | null {
  try {
    return modelOutputSchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null; // Not JSON
  }
}
