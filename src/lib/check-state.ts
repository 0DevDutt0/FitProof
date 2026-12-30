import { SAMPLE } from "@/lib/sample";
import type { CheckRequest, CheckResult } from "@/lib/schemas";

type Texts = { resume: string; jobPost: string };

export type Outcome =
  | { state: "idle" }
  | { state: "checking"; request: CheckRequest }
  | { state: "done"; result: CheckResult }
  | { state: "failed"; problem: string }
  // An edit removed the result, or ended the check that was running.
  | { state: "outdated" };

export type CheckState = Texts & { outcome: Outcome };

export type CheckEvent =
  | { type: "edited"; field: keyof Texts; text: string }
  | { type: "sampleLoaded" }
  | { type: "refused" }
  | { type: "sent"; request: CheckRequest }
  | {
      type: "answered";
      request: CheckRequest;
      answer: { result: CheckResult } | { problem: string };
    };

export const EMPTY_CHECK: CheckState = {
  resume: "",
  jobPost: "",
  outcome: { state: "idle" },
};

/**
 * Keeps both texts and the outcome in step, so a result can never be shown
 * beside text it did not come from.
 */
export function updateCheck(check: CheckState, event: CheckEvent): CheckState {
  switch (event.type) {
    case "edited": {
      const { field, text } = event;
      // Spaces at either end are never sent, so they change nothing.
      const sameText = text.trim() === check[field].trim();
      const outcome = sameText ? check.outcome : afterEdit(check.outcome);
      return { ...check, [field]: text, outcome };
    }
    case "sampleLoaded":
      return { ...SAMPLE, outcome: { state: "idle" } };
    case "refused":
      return { ...check, outcome: { state: "idle" } };
    case "sent":
      return { ...check, outcome: { state: "checking", request: event.request } };
    case "answered": {
      const { outcome } = check;
      // An edit or a newer check came first, so this answer is out of date.
      if (outcome.state !== "checking" || outcome.request !== event.request) {
        return check;
      }
      return {
        ...check,
        outcome:
          "result" in event.answer
            ? { state: "done", result: event.answer.result }
            : { state: "failed", problem: event.answer.problem },
      };
    }
  }
}

function afterEdit({ state }: Outcome): Outcome {
  return { state: state === "idle" || state === "failed" ? "idle" : "outdated" };
}
