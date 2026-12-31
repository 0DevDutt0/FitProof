import {
  apiErrorSchema,
  checkResultSchema,
  type CheckRequest,
  type CheckResult,
} from "@/lib/schemas";

// Longer than the server needs in its worst case (about 34 seconds).
const TIMEOUT_MS = 60_000;

/** Calls the API from the browser. A problem is a message for the visitor. */
export async function requestCheck(
  input: CheckRequest,
): Promise<{ result: CheckResult } | { problem: string }> {
  let body: unknown;
  try {
    const response = await fetch("/api/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = await response.json().catch((error: unknown) => {
      // Not JSON. By name, because Safari's engine throws a DOMException here.
      if ((error as Error).name === "SyntaxError") return null;
      throw error;
    });
  } catch (error) {
    return {
      problem:
        error instanceof DOMException && error.name === "TimeoutError"
          ? "The check took too long. Please try again."
          : "Could not reach FitProof. Check your connection and try again.",
    };
  }

  const result = checkResultSchema.safeParse(body);
  if (result.success) return { result: result.data };
  const failure = apiErrorSchema.safeParse(body);
  return {
    problem: failure.success
      ? failure.data.error.message
      : "Something went wrong. Please try again.",
  };
}
