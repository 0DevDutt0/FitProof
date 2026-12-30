import { describe, expect, test } from "vitest";
import { removeContactDetails } from "@/lib/redact";
import { SAMPLE, replacesOwnText } from "@/lib/sample";
import { checkRequestSchema } from "@/lib/schemas";

test("the sample is a valid request", () => {
  expect(checkRequestSchema.safeParse({ ...SAMPLE, confirmed: true }).success).toBe(true);
});

test("the sample says it is made up and has no contact details", () => {
  expect(SAMPLE.resume).toMatch(/made up/i);
  expect(SAMPLE.jobPost).toMatch(/made up/i);
  expect(removeContactDetails(SAMPLE.resume)).toBe(SAMPLE.resume);
  expect(removeContactDetails(SAMPLE.jobPost)).toBe(SAMPLE.jobPost);
});

describe("replacesOwnText", () => {
  test.each([
    ["both boxes are empty", "", ""],
    ["the boxes hold only spaces", " \n ", "\t"],
    ["the sample is already there", SAMPLE.resume, SAMPLE.jobPost],
    ["the sample only gained spaces", `${SAMPLE.resume}\n`, ` ${SAMPLE.jobPost}`],
    ["one box is empty and the other holds the sample", "", SAMPLE.jobPost],
  ])("is false when %s", (_, resume, jobPost) => {
    expect(replacesOwnText({ resume, jobPost })).toBe(false);
  });

  test.each([
    ["resume, beside an empty job post", "My resume", ""],
    ["resume, beside the sample job post", "My resume", SAMPLE.jobPost],
    ["job post, beside an empty resume", "", "My job post"],
    ["job post, beside the sample resume", SAMPLE.resume, "My job post"],
    ["changes to the sample resume", `${SAMPLE.resume}, Go`, SAMPLE.jobPost],
    ["changes to the sample job post", SAMPLE.resume, `${SAMPLE.jobPost}, Go`],
  ])("is true for the visitor's own %s", (_, resume, jobPost) => {
    expect(replacesOwnText({ resume, jobPost })).toBe(true);
  });
});
