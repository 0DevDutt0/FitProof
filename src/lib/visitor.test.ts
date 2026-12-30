import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { readVisitor } from "@/lib/visitor";

const SECRET = "test-proxy-secret-of-at-least-32-chars";
beforeEach(() => vi.stubEnv("PROXY_SECRET", SECRET));
afterEach(() => vi.unstubAllEnvs());

/** What we make of a request that came through our own proxy. */
const viaProxy = (headers: Record<string, string> = {}) =>
  readVisitor(new Headers({ "x-proxy-secret": SECRET, ...headers }));
const from = (country?: string) =>
  viaProxy(country === undefined ? {} : { "x-visitor-country": country });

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

  test("reads the IP address, or shares one limit when it is unknown", () => {
    expect(viaProxy({ "x-visitor-ip": "203.0.113.7" }).ip).toBe("203.0.113.7");
    expect(viaProxy({ "x-visitor-ip": "" }).ip).toBe("unknown");
    expect(viaProxy().ip).toBe("unknown");
  });

  test("ignores the forwarding header, which visitors can fake", () => {
    expect(viaProxy({ "x-forwarded-for": "203.0.113.7" }).ip).toBe("unknown");
  });
});

describe("DEV_COUNTRY", () => {
  beforeEach(() => vi.stubEnv("DEV_COUNTRY", "IN"));

  test("stands in for an unknown country on a developer's computer", () => {
    expect(readVisitor(new Headers()).geminiAllowed).toBe(true);
    expect(from("DE").geminiAllowed).toBe(false);
  });

  test("does nothing on the live site", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(readVisitor(new Headers()).geminiAllowed).toBe(false);
    expect(from().geminiAllowed).toBe(false);
  });
});

describe("a visitor cannot choose an address or a country", () => {
  const faked = { "x-visitor-ip": "203.0.113.7", "x-visitor-country": "IN" };
  const nobody = { ip: "unknown", geminiAllowed: false };

  test.each([
    ["without the proxy's secret", {}],
    ["with an empty secret", { "x-proxy-secret": "" }],
    ["with a wrong secret", { "x-proxy-secret": "a-wrong-secret-of-at-least-32-chars" }],
    ["with part of the secret", { "x-proxy-secret": SECRET.slice(0, -1) }],
  ])("%s", (_, headers) => {
    expect(readVisitor(new Headers({ ...faked, ...headers }))).toEqual(nobody);
  });

  test.each(["", "anything"])(
    "when PROXY_SECRET is not set and the visitor sends %j",
    (sent) => {
      vi.stubEnv("PROXY_SECRET", "");
      const headers = new Headers({ ...faked, "x-proxy-secret": sent });
      expect(readVisitor(headers)).toEqual(nobody);
    },
  );

  test("by guessing a short secret, because short ones are refused", () => {
    vi.stubEnv("PROXY_SECRET", "too-short");
    expect(() => readVisitor(new Headers(faked))).toThrow("PROXY_SECRET");
  });
});
