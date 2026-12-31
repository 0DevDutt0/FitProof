/**
 * The protections as the built app really serves them. The unit tests cover every
 * case; these show that `next start` applies them.
 */
import { REQUEST_MAX_BYTES } from "../src/lib/schemas";
import { APP_URL, GROQ_URL } from "./support/settings";
import { checksCounted, expect, GO_ANSWER, openPage, test } from "./support/fixtures";

test("every page and API answer carries the security headers", async ({ request }) => {
  for (const response of [
    await request.get("/"),
    await request.post("/api/check", { data: {}, headers: { origin: APP_URL } }),
  ]) {
    const headers = response.headers();
    const policy = headers["content-security-policy"]!;
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).not.toContain("unsafe-eval");
    expect(headers).toMatchObject({
      "x-content-type-options": "nosniff",
      "referrer-policy": "same-origin",
      "permissions-policy": "camera=(), geolocation=(), microphone=()",
      "strict-transport-security": "max-age=31536000",
    });
    expect(headers).not.toHaveProperty("x-powered-by");
    expect(headers).not.toHaveProperty("access-control-allow-origin");
  }
});

for (const [name, status, change] of [
  ["from another website", 403, { origin: "https://other.example" }],
  ["without an Origin", 403, { origin: "" }],
  ["sent as plain text", 415, { origin: APP_URL, "content-type": "text/plain" }],
  ["that is too large", 413, { origin: APP_URL }],
] as const) {
  test(`a request ${name} is refused and costs nothing`, async ({ request, groqCase, db, visitor }) => {
    const check = await groqCase(GO_ANSWER);
    const padding = status === 413 ? "x".repeat(REQUEST_MAX_BYTES) : "";
    const body = JSON.stringify({ resume: check.resume + padding, jobPost: check.jobPost, confirmed: true });

    const response = await request.post("/api/check", {
      data: Buffer.from(body),
      headers: { "content-type": "application/json", ...change },
    });

    expect(response.status()).toBe(status);
    expect(await check.requests()).toEqual([]);
    expect(await checksCounted(db, visitor)).toBe(0);
  });
}

test.describe("another website in the visitor's browser", () => {
  test.use({ otherSites: true });

  test("cannot run a check or use up the visitor's limit", async ({ page, groqCase, db, visitor }) => {
    const check = await groqCase(GO_ANSWER);
    const body = JSON.stringify({ resume: check.resume, jobPost: check.jobPost, confirmed: true });
    await page.goto(`${GROQ_URL}/other-website`);
    const send = (init: { mode: "no-cors" | "cors"; type: string }) =>
      page.evaluate(
        async ({ url, body, mode, type }) => {
          try {
            await fetch(url, { method: "POST", mode, headers: { "content-type": type }, body });
            return "sent";
          } catch {
            return "blocked";
          }
        },
        { url: `${APP_URL}/api/check`, body, ...init },
      );

    // What a browser sends to any website without asking: refused by the app.
    const answer = page.waitForResponse(`${APP_URL}/api/check`);
    await send({ mode: "no-cors", type: "text/plain" });
    expect((await answer).status()).toBe(403);
    // JSON needs the app's permission first, which it never gives.
    expect(await send({ mode: "cors", type: "application/json" })).toBe("blocked");

    expect(await check.requests()).toEqual([]);
    expect(await checksCounted(db, visitor)).toBe(0);
  });
});

test("the built app does not talk to any other website", async ({ page }) => {
  // The fixture fails a test on any request that leaves the app; this loads it all.
  await openPage(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
