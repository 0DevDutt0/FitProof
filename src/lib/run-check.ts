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
  const { output, provider, calls } = await askModel(
    buildPrompt(texts),
    modelChain(options),
  );
  return { result: checkQuotes(output, texts), provider, calls };
}
