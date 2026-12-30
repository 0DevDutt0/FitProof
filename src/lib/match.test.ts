import { describe, expect, test } from "vitest";
import { checkQuotes } from "@/lib/match";
import { checkResultSchema, type ModelOutput } from "@/lib/schemas";

const resume = "Built REST   APIs in Go.\nUsed Docker at work.";
const jobPost = "You must know Go.\nYou need Kubernetes and Docker.";

type Item = ModelOutput["mustHaves"][number];

function check(...mustHaves: Item[]) {
  const result = checkQuotes({ mustHaves }, { resume, jobPost });
  expect(checkResultSchema.safeParse(result).success).toBe(true);
  return result.mustHaves;
}

describe("checkQuotes", () => {
  test.each(["covered", "partial"] as const)(
    "keeps %s when the quote is in the resume, shown as the resume has it",
    (status) => {
      expect(
        check({ jobQuote: "Go", status, resumeQuote: "Built REST APIs in Go" }),
      ).toEqual([
        { jobQuote: "Go", status, resumeQuote: "Built REST   APIs in Go" },
      ]);
    },
  );

  test.each(["covered", "partial"] as const)(
    "marks %s as missing when the quote is not in the resume",
    (status) => {
      expect(
        check({
          jobQuote: "Kubernetes",
          status,
          resumeQuote: "Ran Kubernetes clusters",
        }),
      ).toEqual([
        { jobQuote: "Kubernetes", status: "missing", resumeQuote: null },
      ]);
    },
  );

  test.each([null, "", "  "])(
    "marks covered as missing when the quote is %j",
    (resumeQuote) => {
      expect(
        check({ jobQuote: "Go", status: "covered", resumeQuote }),
      ).toEqual([{ jobQuote: "Go", status: "missing", resumeQuote: null }]);
    },
  );

  test("does not accept a quote that is only in the job post", () => {
    const [item] = check({
      jobQuote: "Kubernetes",
      status: "covered",
      resumeQuote: "You need Kubernetes",
    });
    expect(item?.status).toBe("missing");
  });

  test("keeps missing as missing, even if the model added a real quote", () => {
    expect(
      check({ jobQuote: "Docker", status: "missing", resumeQuote: "Docker" }),
    ).toEqual([{ jobQuote: "Docker", status: "missing", resumeQuote: null }]);
  });

  test("drops a must-have that is not in the job post", () => {
    expect(
      check(
        { jobQuote: "Rust", status: "missing", resumeQuote: null },
        { jobQuote: "Go", status: "covered", resumeQuote: "Go" },
      ).map((item) => item.jobQuote),
    ).toEqual(["Go"]);
  });

  test("counts the must-haves it dropped", () => {
    const claim = (jobQuote: string): Item => ({ jobQuote, status: "missing", resumeQuote: null });
    const rejected = (...quotes: string[]) =>
      checkQuotes({ mustHaves: quotes.map(claim) }, { resume, jobPost }).rejected;
    expect(rejected("Go", "Rust", "Docker", "Cobol")).toBe(2);
    expect(rejected("Rust", "Cobol")).toBe(2);
    expect(rejected("Go")).toBe(0);
    expect(rejected()).toBe(0);
  });

  test("shows the must-have as the job post has it", () => {
    const [item] = check({
      jobQuote: "Go. You need Kubernetes",
      status: "missing",
      resumeQuote: null,
    });
    expect(item?.jobQuote).toBe("Go.\nYou need Kubernetes");
  });

  test("keeps the order and handles an empty list", () => {
    expect(
      check(
        { jobQuote: "Docker", status: "covered", resumeQuote: "Docker" },
        { jobQuote: "Go", status: "missing", resumeQuote: null },
      ).map((item) => item.jobQuote),
    ).toEqual(["Docker", "Go"]);
    expect(check()).toEqual([]);
  });
});
