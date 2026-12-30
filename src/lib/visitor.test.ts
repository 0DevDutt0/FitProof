import { afterEach, describe, expect, test, vi } from "vitest";
import { readVisitor } from "@/lib/visitor";

afterEach(() => vi.unstubAllEnvs());
const from = (country?: string) =>
  readVisitor(new Headers(country === undefined ? {} : { "x-visitor-country": country }));

describe("readVisitor", () => {
  test.each(["IN", "US", "BR"])("allows Gemini in %s", (country) => {
    expect(from(country).geminiAllowed).toBe(true);
  });

  test.each(["DE", "FR", "IE", "IS", "LI", "NO", "GB", "CH", "RE"])(
    "does not allow Gemini in %s",
    (country) => {
      expect(from(country).geminiAllowed).toBe(false);
    },
  );

  test.each([undefined, "", "??", "in", "India"])(
    "does not allow Gemini when the country is unknown: %j",
    (country) => {
      expect(from(country).geminiAllowed).toBe(false);
    },
  );

  test("DEV_COUNTRY stands in when there is no country header", () => {
    vi.stubEnv("DEV_COUNTRY", "IN");
    expect(from().geminiAllowed).toBe(true);
    expect(from("DE").geminiAllowed).toBe(false);
  });

  test("reads the IP address, or shares one limit when it is unknown", () => {
    expect(readVisitor(new Headers({ "x-visitor-ip": "203.0.113.7" })).ip).toBe(
      "203.0.113.7",
    );
    expect(readVisitor(new Headers()).ip).toBe("unknown");
  });

  test("ignores the forwarding header, which visitors can fake", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.7" });
    expect(readVisitor(headers).ip).toBe("unknown");
  });
});
