import type { Page } from "@playwright/test";
import { APP_URL } from "./support/settings";
import {
  checksCounted,
  expect,
  fillForm,
  GO_ANSWER,
  openPage,
  problem,
  results,
  submitButton,
  test,
  type GroqCase,
} from "./support/fixtures";

const NOT_RESPONDING =
  "FitProof is temporarily unavailable, because the AI service is not responding.";
const UNUSABLE = "The AI service did not give a usable answer. Please try again.";

async function submit(page: Page, check: GroqCase) {
  await openPage(page);
  await fillForm(page, check);
  await submitButton(page).click();
}

for (const [name, reply, message] of [
  [
    "Groq's free limit is used up",
    { status: 429 },
    "FitProof is temporarily unavailable, because the free AI limit has been reached.",
  ],
  ["Groq fails", { status: 500 }, NOT_RESPONDING],
  ["Groq hangs up", { hangUp: true }, NOT_RESPONDING],
] as const) {
  test(`says that FitProof is unavailable when ${name}`, async ({ page, groqCase }) => {
    const check = await groqCase(reply);

    await submit(page, check);

    await expect(problem(page)).toContainText(message);
    await expect(results(page)).toBeHidden();
    await expect(submitButton(page)).toHaveText("Check the match");
    expect(await check.requests()).toHaveLength(1);
  });
}

test("the next check works after one that failed", async ({ page, groqCase }) => {
  const check = await groqCase({ status: 503 }, GO_ANSWER);
  await submit(page, check);
  await expect(problem(page)).toContainText(NOT_RESPONDING);

  await submitButton(page).click();

  await expect(page.getByRole("heading", { name: "1 of 2 must-haves covered" })).toBeVisible();
  await expect(problem(page)).toBeHidden();
});

test.describe("an AI answer that cannot be used", () => {
  for (const [name, answer] of [
    ["is not JSON", "No requirements here."],
    ["has the wrong shape", '{"mustHaves":"Go"}'],
  ] as const) {
    test(`${name}: asked twice, then explained`, async ({ page, groqCase }) => {
      const check = await groqCase({ answer });

      await submit(page, check);

      await expect(problem(page)).toContainText(UNUSABLE);
      expect(await check.requests()).toHaveLength(2);
    });
  }

  test("is replaced by the second answer when that one is good", async ({ page, groqCase }) => {
    const check = await groqCase({ answer: "Not JSON" }, GO_ANSWER);

    await submit(page, check);

    await expect(page.getByRole("heading", { name: "1 of 2 must-haves covered" })).toBeVisible();
    expect(await check.requests()).toHaveLength(2);
  });

  test("lists only requirements the job post does not have: refused", async ({
    page,
    groqCase,
  }) => {
    const check = await groqCase({
      answer: '{"mustHaves":[{"jobQuote":"Must know Cobol","status":"missing","resumeQuote":null}]}',
    });

    await submit(page, check);

    await expect(problem(page)).toContainText(
      "The AI listed requirements that are not in your job post, so its answer was not used.",
    );
    await expect(page.getByText("Cobol")).toBeHidden();
  });
});

test("an answer without requirements is a result, not an error", async ({ page, groqCase }) => {
  const check = await groqCase({ answer: '{"mustHaves":[]}' });

  await submit(page, check);

  await expect(page.getByRole("heading", { name: "No must-haves found" })).toBeFocused();
  await expect(results(page)).toContainText("The AI did not find any requirements");
  await expect(problem(page)).toBeHidden();
});

test("the eleventh check of the day is refused before it reaches Groq", async ({
  page,
  groqCase,
  db,
  visitor,
}) => {
  const check = await groqCase(GO_ANSWER);
  const data = { resume: check.resume, jobPost: check.jobPost, confirmed: true };
  const post = (headers: Record<string, string> = {}) =>
    page.request.post("/api/check", { data, headers: { origin: APP_URL, ...headers } });
  for (let i = 0; i < 10; i++) expect((await post()).status()).toBe(200);

  await submit(page, check);

  await expect(problem(page)).toContainText("You have used today's 10 checks. Please come back tomorrow.");
  expect(await check.requests()).toHaveLength(10);
  expect(await checksCounted(db, visitor)).toBe(11);
  // Another visitor has a limit of their own.
  expect((await post({ "x-visitor-ip": `${visitor}-other` })).status()).toBe(200);
});

test("says so when FitProof cannot be reached", async ({ page, groqCase }) => {
  const check = await groqCase();
  await page.route("**/api/check", (route) => route.abort("connectionfailed"));

  await submit(page, check);

  await expect(problem(page)).toContainText("Could not reach FitProof. Check your connection and try again.");
});

test("explains an error page from a server in between", async ({ page, groqCase }) => {
  const check = await groqCase();
  await page.route("**/api/check", (route) =>
    route.fulfill({ status: 504, contentType: "text/html", body: "<h1>504 Gateway Timeout</h1>" }),
  );

  await submit(page, check);

  await expect(problem(page)).toContainText("Something went wrong. Please try again.");
  await expect(page.getByText("504 Gateway Timeout")).toBeHidden();
});
