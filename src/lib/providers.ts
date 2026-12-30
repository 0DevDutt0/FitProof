import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import Groq from "groq-sdk";
import { z } from "zod";
import { ProviderError, type Provider } from "@/lib/ask-model";
import { modelOutputSchema } from "@/lib/schemas";

const GEMINI_MODEL = "gemini-3.5-flash-lite";
const GROQ_MODEL = "openai/gpt-oss-120b";
const GROQ_MAX_OUTPUT_TOKENS = 4_096;

// Groq's docs don't say which of these keywords strict mode accepts, so leave
// them out. Zod still enforces them on the answer.
const { $schema: _, ...outputJsonSchema } = z.toJSONSchema(modelOutputSchema, {
  override: ({ jsonSchema }) => {
    delete jsonSchema.minLength;
    delete jsonSchema.maxItems;
  },
});

/** The order in which to try the models. Three calls at most. */
export function modelChain(options: { geminiAllowed: boolean }): Provider[] {
  const groq = createGroq();
  if (!options.geminiAllowed) return [groq, groq];
  const gemini = createGemini();
  return [gemini, gemini, groq];
}

function createGemini(): Provider {
  // The SDK only retries when retryOptions is set, so it is left out.
  const client = new GoogleGenAI({ apiKey: requireEnv("GEMINI_API_KEY") });
  return {
    name: "gemini",
    generate: (prompt, signal) =>
      hideDetails(signal, async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: prompt.user,
          config: {
            systemInstruction: prompt.system,
            responseMimeType: "application/json",
            responseJsonSchema: outputJsonSchema,
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            abortSignal: signal,
          },
        });
        return response.text ?? "";
      }),
  };
}

function createGroq(): Provider {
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

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. See .env.example.`);
  return value;
}
