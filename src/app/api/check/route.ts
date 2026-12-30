import { AllModelsFailedError } from "@/lib/ask-model";
import { ConfigError } from "@/lib/env";
import { runCheck } from "@/lib/run-check";
import {
  checkRequestSchema,
  type ApiError,
  type CheckRequest,
} from "@/lib/schemas";
import { CHECKS_PER_DAY, countVisit, saveRun } from "@/lib/store";
import { readVisitor } from "@/lib/visitor";

export async function POST(request: Request): Promise<Response> {
  const input = await readInput(request);
  if ("problem" in input) return fail(400, "invalid_input", input.problem);

  try {
    const startedAt = performance.now();
    const { ip, geminiAllowed } = readVisitor(request.headers);
    if (!(await countVisit(ip, new Date()))) {
      return fail(
        429,
        "visitor_limit",
        `You have used today's ${CHECKS_PER_DAY} checks. Please come back tomorrow.`,
      );
    }

    const check = await runCheck(input.data, { geminiAllowed });
    const totalMs = Math.round(performance.now() - startedAt);
    await saveRun(check, totalMs, new Date()).catch((error: unknown) =>
      logSafely("Could not save the run", error),
    );
    return Response.json(check.result);
  } catch (error) {
    if (error instanceof AllModelsFailedError) {
      return error.freeLimitReached
        ? fail(
            503,
            "free_limit",
            "The free AI limit has been reached for now. Please try again in a few minutes, or tomorrow.",
          )
        : fail(
            502,
            "model_failed",
            "The AI service did not give a usable answer. Please try again.",
          );
    }
    logSafely("Check failed", error);
    return fail(
      503,
      "unavailable",
      "FitProof is not available right now. Please try again later.",
    );
  }
}

async function readInput(
  request: Request,
): Promise<{ data: CheckRequest } | { problem: string }> {
  const unreadable = "The request could not be read. Please try again.";
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { problem: unreadable };
  }
  const parsed = checkRequestSchema.safeParse(body);
  if (parsed.success) return { data: parsed.data };
  // Issues with a path belong to a field and have a message we wrote.
  const issue = parsed.error.issues.find(({ path }) => path.length > 0);
  return { problem: issue?.message ?? unreadable };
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
