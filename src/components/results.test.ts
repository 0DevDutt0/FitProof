import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { Results } from "@/components/results";
import type { CheckResult } from "@/lib/schemas";

const go = { jobQuote: "Go", status: "missing", resumeQuote: null } as const;
/** The words a visitor reads, without the HTML around them. */
const show = (result: CheckResult) =>
  renderToStaticMarkup(createElement(Results, { result, headingRef: null }))
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&#x27;", "'")
    .replace(/\s+/g, " ");

describe("Results", () => {
  test("says that the AI found no must-haves when it listed none", () => {
    const text = show({ mustHaves: [], rejected: 0 });
    expect(text).toContain("No must-haves found");
    expect(text).toContain("The AI did not find any requirements");
  });

  test.each([
    [1, "The AI listed 1 more, but not in the job post's own words, so FitProof left it out."],
    [2, "The AI listed 2 more, but not in the job post's own words, so FitProof left them out."],
  ])("says so when %i must-haves were left out", (rejected, sentence) => {
    const text = show({ mustHaves: [go], rejected });
    expect(text).toContain("0 of 1 must-haves covered");
    expect(text).toContain(sentence);
    expect(text).toContain("This list may be incomplete.");
  });

  test("does not mention left out must-haves when there are none", () => {
    expect(show({ mustHaves: [go], rejected: 0 })).not.toContain("more, but not");
  });
});
