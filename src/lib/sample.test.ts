import { expect, test } from "vitest";
import { removeContactDetails } from "@/lib/redact";
import { SAMPLE } from "@/lib/sample";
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
