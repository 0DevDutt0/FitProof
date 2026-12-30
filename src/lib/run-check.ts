import { askModel, type ModelCall, type ProviderName } from "@/lib/ask-model";
import { checkQuotes } from "@/lib/match";
import { buildPrompt } from "@/lib/prompt";
import { modelChain } from "@/lib/providers";
import { removeContactDetails } from "@/lib/redact";
import type { CheckResult } from "@/lib/schemas";

export type CompletedCheck = {
  result: CheckResult;
  provider: ProviderName;
  calls: ModelCall[];
};

export async function runCheck(
  pasted: { resume: string; jobPost: string },
  options: { geminiAllowed: boolean },
): Promise<CompletedCheck> {
  const texts = {
    resume: removeContactDetails(pasted.resume),
    jobPost: removeContactDetails(pasted.jobPost),
  };
  return askModel(buildPrompt(texts), modelChain(options), (output) => {
    const result = checkQuotes(output, texts);
    // An answer that was all made up must not pass for an empty job post.
    const allRejected = result.mustHaves.length === 0 && result.rejected > 0;
    return allRejected ? null : result;
  });
}
