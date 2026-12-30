import { describe, expect, test, vi } from "vitest";
import {
  JOB_POST_MAX_CHARS,
  MAX_MUST_HAVES,
  REQUEST_MAX_BYTES,
  RESUME_MAX_CHARS,
  checkRequestSchema,
  checkResultSchema,
  modelOutputSchema,
} from "@/lib/schemas";

// Runs before the imports above, so it sees what they do while they load.
const builtFromText = vi.hoisted(() => {
  const calls: unknown[][] = [];
  globalThis.Function = new Proxy(Function, {
    construct(target, args) {
      calls.push(args);
      return Reflect.construct(target, args);
    },
  });
  return calls;
});

test("never tries to run text as code, which our security policy reports", () => {
  checkRequestSchema.safeParse({});
  expect(builtFromText).toEqual([]);
});

describe("checkRequestSchema", () => {
  const valid = {
    resume: "Built APIs in Go.",
    jobPost: "Must know Go.",
    confirmed: true,
  };

  test("accepts a resume and job post", () => {
    expect(checkRequestSchema.parse(valid)).toEqual(valid);
  });

  test("trims surrounding whitespace", () => {
    const parsed = checkRequestSchema.parse({ ...valid, resume: "\n  Go  \n" });
    expect(parsed.resume).toBe("Go");
  });

  test.each(["resume", "jobPost"])("rejects a blank %s", (field) => {
    const result = checkRequestSchema.safeParse({ ...valid, [field]: " \n " });
    expect(result.success).toBe(false);
  });

  test.each([
    ["resume", RESUME_MAX_CHARS],
    ["jobPost", JOB_POST_MAX_CHARS],
  ])("accepts %s at its limit and rejects one character more", (field, max) => {
    const withLength = (length: number) =>
      checkRequestSchema.safeParse({ ...valid, [field]: "a".repeat(length) });
    expect(withLength(max).success).toBe(true);
    expect(withLength(max + 1).success).toBe(false);
  });

  test("uses the approved limits", () => {
    expect(RESUME_MAX_CHARS).toBe(12_000);
    expect(JOB_POST_MAX_CHARS).toBe(8_000);
  });

  test("the longest valid request fits in the byte limit", () => {
    // JSON writes this character as \u0001, so it takes six bytes.
    const longest = {
      resume: "\u0001".repeat(RESUME_MAX_CHARS),
      jobPost: "\u0001".repeat(JOB_POST_MAX_CHARS),
      confirmed: true,
    };
    expect(checkRequestSchema.safeParse(longest).success).toBe(true);
    const bytes = Buffer.byteLength(JSON.stringify(longest));
    expect(bytes).toBeGreaterThan(120_000);
    expect(bytes).toBeLessThanOrEqual(REQUEST_MAX_BYTES);
  });

  test.each([false, undefined])(
    "rejects a request when the privacy box is %s",
    (confirmed) => {
      const result = checkRequestSchema.safeParse({ ...valid, confirmed });
      expect(result.success).toBe(false);
    },
  );

  test("never repeats the pasted text in its errors", () => {
    const secret = "SECRET-RESUME-TEXT ";
    const result = checkRequestSchema.safeParse({
      ...valid,
      resume: secret.repeat(1_000),
      jobPost: 42,
    });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error)).not.toContain("SECRET");
  });
});

describe("modelOutputSchema", () => {
  const item = {
    jobQuote: "Go",
    status: "covered",
    resumeQuote: "Built APIs in Go",
  };
  const accepts = (mustHaves: unknown) =>
    modelOutputSchema.safeParse({ mustHaves }).success;

  test("accepts each status", () => {
    expect(
      accepts([
        item,
        { ...item, status: "partial" },
        { ...item, status: "missing", resumeQuote: null },
      ]),
    ).toBe(true);
  });

  test("accepts a covered item without a quote, so the quote check can mark it missing", () => {
    expect(accepts([{ ...item, resumeQuote: null }])).toBe(true);
  });

  test("accepts a job post with no must-haves", () => {
    expect(accepts([])).toBe(true);
  });

  test("rejects an unknown status", () => {
    expect(accepts([{ ...item, status: "probably" }])).toBe(false);
  });

  test.each(["jobQuote", "status", "resumeQuote"])(
    "rejects an item without %s",
    (field) => {
      expect(accepts([{ ...item, [field]: undefined }])).toBe(false);
    },
  );

  test("rejects a skill name written by the model", () => {
    expect(accepts([{ ...item, name: "Kubernetes" }])).toBe(false);
  });

  test("rejects extra fields", () => {
    expect(accepts([{ ...item, note: "hired!" }])).toBe(false);
  });

  test("rejects a blank job quote", () => {
    expect(accepts([{ ...item, jobQuote: "  " }])).toBe(false);
  });

  test("rejects more must-haves than the limit", () => {
    expect(accepts(Array(MAX_MUST_HAVES).fill(item))).toBe(true);
    expect(accepts(Array(MAX_MUST_HAVES + 1).fill(item))).toBe(false);
  });
});

describe("checkResultSchema", () => {
  const base = { jobQuote: "Go" };
  const accepts = (item: unknown) =>
    checkResultSchema.safeParse({ mustHaves: [item], rejected: 0 }).success;

  test.each(["covered", "partial"])("%s needs a resume quote", (status) => {
    expect(accepts({ ...base, status, resumeQuote: "APIs in Go" })).toBe(true);
    expect(accepts({ ...base, status, resumeQuote: null })).toBe(false);
    expect(accepts({ ...base, status, resumeQuote: "  " })).toBe(false);
  });

  test("missing cannot carry a resume quote", () => {
    expect(accepts({ ...base, status: "missing", resumeQuote: null })).toBe(true);
    expect(accepts({ ...base, status: "missing", resumeQuote: "Go" })).toBe(false);
  });

  test("an empty list means none were found, never that all were rejected", () => {
    const empty = (rejected?: number) =>
      checkResultSchema.safeParse({ mustHaves: [], rejected }).success;
    expect(empty(0)).toBe(true);
    expect(empty(2)).toBe(false);
    expect(empty(undefined)).toBe(false);
  });
});
