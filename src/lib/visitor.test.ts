import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { readVisitorIp } from "@/lib/visitor";

const SECRET = "test-proxy-secret-of-at-least-32-chars";
beforeEach(() => vi.stubEnv("PROXY_SECRET", SECRET));
afterEach(() => vi.unstubAllEnvs());

/** What we make of a request that came through our own proxy. */
const viaProxy = (headers: Record<string, string> = {}) =>
  readVisitorIp(new Headers({ "x-proxy-secret": SECRET, ...headers }));

describe("readVisitorIp", () => {
  test("reads the IP address, or shares one limit when it is unknown", () => {
    expect(viaProxy({ "x-visitor-ip": "203.0.113.7" })).toBe("203.0.113.7");
    expect(viaProxy({ "x-visitor-ip": "" })).toBe("unknown");
    expect(viaProxy()).toBe("unknown");
  });

  test("ignores the forwarding header, which visitors can fake", () => {
    expect(viaProxy({ "x-forwarded-for": "203.0.113.7" })).toBe("unknown");
  });
});

describe("a visitor cannot choose an address", () => {
  const faked = { "x-visitor-ip": "203.0.113.7" };

  test.each([
    ["without the proxy's secret", {}],
    ["with an empty secret", { "x-proxy-secret": "" }],
    ["with a wrong secret", { "x-proxy-secret": "a-wrong-secret-of-at-least-32-chars" }],
    ["with part of the secret", { "x-proxy-secret": SECRET.slice(0, -1) }],
  ])("%s", (_, headers) => {
    expect(readVisitorIp(new Headers({ ...faked, ...headers }))).toBe("unknown");
  });

  test.each(["", "anything"])(
    "when PROXY_SECRET is not set and the visitor sends %j",
    (sent) => {
      vi.stubEnv("PROXY_SECRET", "");
      const headers = new Headers({ ...faked, "x-proxy-secret": sent });
      expect(readVisitorIp(headers)).toBe("unknown");
    },
  );

  test("by guessing a short secret, because short ones are refused", () => {
    vi.stubEnv("PROXY_SECRET", "too-short");
    expect(() => readVisitorIp(new Headers(faked))).toThrow("PROXY_SECRET");
  });
});
