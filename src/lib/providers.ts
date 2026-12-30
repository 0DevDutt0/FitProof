import Groq from "groq-sdk";
import { z } from "zod";
import { ProviderError, type Provider } from "@/lib/ask-model";
import { requireEnv } from "@/lib/env";
import { modelOutputSchema } from "@/lib/schemas";

const GROQ_MODEL = "openai/gpt-oss-120b";
const GROQ_MAX_OUTPUT_TOKENS = 4_096;

// Groq's docs don't say which of these keywords strict mode accepts, so leave
// them out. Zod still enforces them on the answer.
const outputJsonSchema = z.toJSONSchema(modelOutputSchema, {
  override: ({ jsonSchema }) => {
    delete jsonSchema.minLength;
    delete jsonSchema.maxItems;
  },
});
delete outputJsonSchema.$schema;

/** The only service that gets the pasted text. */
export function createGroq(): Provider {
  const client = new Groq({
    apiKey: requireEnv("GROQ_API_KEY"),
    maxRetries: 0,
  });
  return {
    name: "groq",
    generate: (prompt, signal) =>
      hideDetails(signal, async () => {
        const response = await client.chat.completions.create(
          {
            model: GROQ_MODEL,
            messages: [
              { role: "system", content: prompt.system },
              { role: "user", content: prompt.user },
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "must_haves",
                strict: true,
                schema: outputJsonSchema,
              },
            },
            reasoning_effort: "low",
            include_reasoning: false,
            max_completion_tokens: GROQ_MAX_OUTPUT_TOKENS,
          },
          { signal },
        );
        return response.choices[0]?.message.content ?? "";
      }),
  };
}

/** Replaces SDK errors, which can repeat the pasted text, with a plain one. */
async function hideDetails(
  signal: AbortSignal,
  call: () => Promise<string>,
): Promise<string> {
  try {
    return await call();
  } catch (error) {
    if (signal.aborted) throw new ProviderError("timeout");
    const { status } = error as { status?: number };
    throw new ProviderError(status === 429 ? "rate_limited" : "failed");
  }
}
