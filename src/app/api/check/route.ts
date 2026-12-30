import { ModelFailedError } from "@/lib/ask-model";
import { ConfigError } from "@/lib/env";
import { isJson, isSameOrigin, readText } from "@/lib/request-guard";
import { runCheck } from "@/lib/run-check";
import {
  REQUEST_MAX_BYTES,
  checkRequestSchema,
  type ApiError,
  type CheckRequest,
} from "@/lib/schemas";
import { CHECKS_PER_DAY, countVisit, saveRun } from "@/lib/store";
import { readVisitorIp } from "@/lib/visitor";

export async function POST(request: Request): Promise<Response> {
  // First, so another website can't use up a visitor's checks or the AI quota.
  if (!isSameOrigin(request.headers)) {
    return fail(
      403,
      "wrong_origin",
      "This request did not come from the FitProof page. Please reload the page and try again.",
    );
  }
  const input = await readInput(request);
  if ("problem" in input) return fail(input.status, "invalid_input", input.problem);

  try {
    const startedAt = performance.now();
    const ip = readVisitorIp(request.headers);
    if (!(await countVisit(ip, new Date()))) {
      return fail(
        429,
        "visitor_limit",
        `You have used today's ${CHECKS_PER_DAY} checks. Please come back tomorrow.`,
      );
    }

    const check = await runCheck(input.data);
    const totalMs = Math.round(performance.now() - startedAt);
    await saveRun(check, totalMs, new Date()).catch((error: unknown) =>
      logSafely("Could not save the run", error),
    );
    return Response.json(check.result);
  } catch (error) {
    if (error instanceof ModelFailedError) return explainNoAnswer(error.reason);
    logSafely("Check failed", error);
    return fail(
      503,
      "unavailable",
      "FitProof is not available right now. Please try again later.",
    );
  }
}

function explainNoAnswer(reason: ModelFailedError["reason"]): Response {
  switch (reason) {
    case "rate_limited":
      return fail(
        503,
        "free_limit",
        "FitProof is temporarily unavailable, because the free AI limit has been reached. Please try again in a few minutes, or tomorrow.",
      );
    case "timeout":
    case "failed":
      return fail(
        503,
        "unavailable",
        "FitProof is temporarily unavailable, because the AI service is not responding. Please try again in a few minutes.",
      );
    case "rejected":
      return fail(
        502,
        "model_failed",
        "The AI listed requirements that are not in your job post, so its answer was not used. Please try again.",
      );
    case "invalid":
      return fail(
        502,
        "model_failed",
        "The AI service did not give a usable answer. Please try again.",
      );
  }
}

async function readInput(
  request: Request,
): Promise<{ data: CheckRequest } | { status: number; problem: string }> {
  const unreadable = "The request could not be read. Please try again.";
  if (!isJson(request.headers)) return { status: 415, problem: unreadable };

  let body: unknown;
  try {
    const text = await readText(request, REQUEST_MAX_BYTES);
    if (text === null) {
      return {
        status: 413,
        problem: "The resume and job post are too long. Please shorten them.",
      };
    }
    body = JSON.parse(text);
  } catch {
    return { status: 400, problem: unreadable };
  }
  const parsed = checkRequestSchema.safeParse(body);
  if (parsed.success) return { data: parsed.data };
  // Issues with a path belong to a field and have a message we wrote.
  const issue = parsed.error.issues.find(({ path }) => path.length > 0);
  return { status: 400, problem: issue?.message ?? unreadable };
}

function fail(
  status: number,
  code: ApiError["error"]["code"],
  message: string,
): Response {
  return Response.json({ error: { code, message } } satisfies ApiError, {
    status,
  });
}

/** Error messages can repeat pasted text, so only our own are logged. */
function logSafely(what: string, error: unknown) {
  const reason =
    error instanceof ConfigError
      ? error.message
      : error instanceof Error
        ? error.name
        : "unknown error";
  console.error(`${what}: ${reason}`);
}
