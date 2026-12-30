import { findQuote } from "@/lib/quotes";
import type { CheckedMustHave, CheckResult, ModelOutput } from "@/lib/schemas";

/**
 * Turns the model's claims into results we can prove. A must-have that is not
 * in the job post is rejected, and one without a real resume quote is missing.
 */
export function checkQuotes(
  output: ModelOutput,
  { resume, jobPost }: { resume: string; jobPost: string },
): CheckResult {
  const mustHaves: CheckedMustHave[] = [];
  let rejected = 0;
  for (const item of output.mustHaves) {
    const jobQuote = findQuote(jobPost, item.jobQuote);
    if (jobQuote === null) {
      rejected++;
      continue;
    }

    const resumeQuote = findQuote(resume, item.resumeQuote ?? "");
    if (item.status === "missing" || resumeQuote === null) {
      mustHaves.push({ jobQuote, status: "missing", resumeQuote: null });
    } else {
      mustHaves.push({ jobQuote, status: item.status, resumeQuote });
    }
  }
  return { mustHaves, rejected };
}
