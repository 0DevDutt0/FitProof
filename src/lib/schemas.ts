import { z } from "zod";

export const RESUME_MAX_CHARS = 12_000;
export const JOB_POST_MAX_CHARS = 8_000;
export const MAX_MUST_HAVES = 30;

const nonBlank = z.string().trim().min(1);

/** What the browser sends to the API. The messages are shown to the visitor. */
export const checkRequestSchema = z.strictObject({
  resume: pastedText("resume", RESUME_MAX_CHARS),
  jobPost: pastedText("job post", JOB_POST_MAX_CHARS),
  confirmed: z.literal(true, {
    error: "Please tick the box to confirm before checking.",
  }),
});

function pastedText(name: string, max: number) {
  const blank = `Please paste your ${name}.`;
  const tooLong = `Your ${name} is over ${max.toLocaleString("en-US")} characters. Please shorten it.`;
  return z.string({ error: blank }).trim().min(1, blank).max(max, tooLong);
}

/**
 * What the model must return. This only checks the shape: the quotes are
 * claims that still have to be checked against the pasted text.
 */
export const modelOutputSchema = z.strictObject({
  mustHaves: z
    .array(
      z.strictObject({
        // The must-have in the job post's own words. There is no free-text name,
        // because the model could invent a skill there.
        jobQuote: nonBlank,
        status: z.enum(["covered", "partial", "missing"]),
        resumeQuote: z.string().nullable(),
      }),
    )
    .max(MAX_MUST_HAVES),
});

/** A must-have after the quote check: covered and partial always have proof. */
export const checkedMustHaveSchema = z.discriminatedUnion("status", [
  z.strictObject({
    jobQuote: nonBlank,
    status: z.enum(["covered", "partial"]),
    resumeQuote: nonBlank,
  }),
  z.strictObject({
    jobQuote: nonBlank,
    status: z.literal("missing"),
    resumeQuote: z.null(),
  }),
]);

/** What the visitor sees. */
export const checkResultSchema = z.strictObject({
  mustHaves: z.array(checkedMustHaveSchema),
});

/** What the API sends when a check fails. The message is for the visitor. */
export const apiErrorSchema = z.strictObject({
  error: z.strictObject({
    code: z.enum([
      "invalid_input",
      "visitor_limit",
      "free_limit",
      "model_failed",
      "unavailable",
    ]),
    message: nonBlank,
  }),
});

export type CheckRequest = z.infer<typeof checkRequestSchema>;
export type ModelOutput = z.infer<typeof modelOutputSchema>;
export type CheckedMustHave = z.infer<typeof checkedMustHaveSchema>;
export type CheckResult = z.infer<typeof checkResultSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;
