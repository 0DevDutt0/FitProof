import { afterEach, describe, expect, test, vi } from "vitest";
import nextConfig from "../next.config";

afterEach(() => vi.unstubAllEnvs());

/** The headers sent with every page and API answer, by name. */
async function headersIn(mode: "production" | "development") {
  vi.stubEnv("NODE_ENV", mode);
  const rules = (await nextConfig.headers?.()) ?? [];
  expect(rules.map((rule) => rule.source)).toEqual(["/(.*)"]);
  return new Map(rules[0]!.headers.map(({ key, value }) => [key, value]));
}

/** The content security policy as a list of sources for each directive. */
async function policyIn(mode: "production" | "development") {
  const policy = (await headersIn(mode)).get("Content-Security-Policy") ?? "";
  return new Map(
    policy.split("; ").map((directive) => {
      const [name = "", ...sources] = directive.split(" ");
      return [name, sources];
    }),
  );
}

describe("Content-Security-Policy", () => {
  test("no other website can show our page in a frame", async () => {
    expect((await policyIn("production")).get("frame-ancestors")).toEqual(["'none'"]);
  });

  test("everything comes from our own site, and nothing goes elsewhere", async () => {
    const policy = await policyIn("production");
    expect(policy.get("default-src")).toEqual(["'self'"]);
    expect(policy.get("form-action")).toEqual(["'self'"]);
    expect(policy.get("object-src")).toEqual(["'none'"]);
    expect(policy.get("base-uri")).toEqual(["'none'"]);
    const allowed = new Set(["'self'", "'none'", "'unsafe-inline'"]);
    expect([...policy.values()].flat().filter((source) => !allowed.has(source))).toEqual([]);
  });

  test("eval is only allowed in development, where React needs it", async () => {
    expect((await policyIn("production")).get("script-src")).not.toContain("'unsafe-eval'");
    expect((await policyIn("development")).get("script-src")).toContain("'unsafe-eval'");
  });
});

test("HTTPS is only made permanent on the live site", async () => {
  expect((await headersIn("production")).get("Strict-Transport-Security")).toBe(
    "max-age=31536000",
  );
  expect((await headersIn("development")).has("Strict-Transport-Security")).toBe(false);
});

test.each([
  ["X-Content-Type-Options", "nosniff"],
  ["Referrer-Policy", "same-origin"],
  ["Permissions-Policy", "camera=(), geolocation=(), microphone=()"],
])("sends %s", async (name, value) => {
  expect((await headersIn("production")).get(name)).toBe(value);
});

test("does not say which framework runs the site", () => {
  expect(nextConfig.poweredByHeader).toBe(false);
});
