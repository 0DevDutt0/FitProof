import type { Page, Route } from "@playwright/test";
import {
  confirmBox,
  expect,
  fillForm,
  GO_ANSWER,
  holdChecks,
  jobPostBox,
  openPage,
  outdatedNotice,
  results,
  resumeBox,
  sampleButton,
  submitButton,
  test,
} from "./support/fixtures";

test("the sample gives a result in which only real quotes count", async ({ page }) => {
  await openPage(page);
  await sampleButton(page).click();
  await confirmBox(page).check();
  await submitButton(page).click();

  const heading = page.getByRole("heading", { name: "3 of 7 must-haves covered" });
  await expect(heading).toBeFocused();
  await expect(results(page)).toContainText("2 partly covered, 2 missing.");
  // The requirement that is not in the job post is left out, and counted.
  await expect(results(page)).toContainText("The AI listed 1 more, but not in the job post's own words");
  await expect(results(page)).not.toContainText("Terraform");

  const item = (name: string) => results(page).getByRole("listitem").filter({ hasText: name });
  await expect(item("Strong TypeScript and Node.js")).toContainText("Covered");
  await expect(item("Strong TypeScript and Node.js").getByRole("blockquote")).toHaveText(
    "Built and maintained REST APIs in Node.js and TypeScript",
  );
  await expect(item("4+ years of backend development")).toContainText("Partly covered");
  await expect(item("Kubernetes")).toContainText("Missing");
  // The invented proof is not shown, and the claim does not count.
  await expect(item("Experience with AWS")).toContainText("Missing");
  await expect(item("Experience with AWS")).toContainText("No proof found in the resume.");
  await expect(results(page)).not.toContainText("Deployed services on AWS");
});

test("shows that it is working, and sends one check however often it is asked", async ({
  page,
  groqCase,
}) => {
  const check = await groqCase();
  const held = await holdChecks(page);
  await openPage(page);
  await fillForm(page, check);

  await submitButton(page).dblclick();

  await expect(submitButton(page)).toHaveText("Checking…");
  await expect(submitButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText("Finding the must-haves and checking every quote.")).toBeVisible();
  await expect(resumeBox(page)).not.toBeEditable();
  await expect(jobPostBox(page)).not.toBeEditable();
  await expect(confirmBox(page)).toBeDisabled();
  await expect(sampleButton(page)).toBeDisabled();

  await submitButton(page).click({ force: true });
  await submitButton(page).press("Enter");
  expect(held).toHaveLength(1);

  await held[0]!.abort();
  await expect(submitButton(page)).toHaveText("Check the match");
  await expect(resumeBox(page)).toBeEditable();
  expect(held).toHaveLength(1);
});

for (const [box, locate] of [["resume", resumeBox], ["job post", jobPostBox]] as const) {
  test(`an edit to the ${box} removes the result`, async ({ page, groqCase }) => {
    const check = await groqCase(GO_ANSWER);
    await openPage(page);
    await fillForm(page, check);
    await submitButton(page).click();
    await expect(results(page)).toBeVisible();

    await locate(page).press("End");
    await locate(page).pressSequentially(" and more");

    await expect(results(page)).toBeHidden();
    await expect(outdatedNotice(page)).toBeVisible();
  });
}

// The boxes are locked during a check. These two tests force an edit past the
// lock, as an autofill tool or a browser extension could, to show that a late
// answer still cannot appear beside text it did not come from.
test.describe("late answers", () => {
  test("an answer to text that has since changed is not shown", async ({ page, groqCase }) => {
    const answered = await groqCase(GO_ANSWER);
    const held = await holdChecks(page);
    await openPage(page);
    await fillForm(page, answered);
    await submitButton(page).click();
    await expect.poll(() => held.length).toBe(1);

    await forceEdit(page, `${answered.resume} Also Rust.`);
    await expect(outdatedNotice(page)).toBeVisible();
    await release(page, held[0]!);

    expect(await answered.requests()).toHaveLength(1);
    await expect(outdatedNotice(page)).toBeVisible();
    await expect(results(page)).toBeHidden();
  });

  test("an older answer that arrives last does not replace a newer one", async ({
    page,
    groqCase,
  }) => {
    const older = await groqCase({ answer: '{"mustHaves":[]}' });
    const newer = await groqCase(GO_ANSWER);
    const held = await holdChecks(page);
    await openPage(page);
    await fillForm(page, older);
    await submitButton(page).click();
    await expect.poll(() => held.length).toBe(1);

    await forceEdit(page, newer.resume);
    await submitButton(page).click();
    await expect.poll(() => held.length).toBe(2);
    await release(page, held[1]!);
    const heading = page.getByRole("heading", { name: "1 of 2 must-haves covered" });
    await expect(heading).toBeVisible();

    await release(page, held[0]!);

    expect(await older.requests()).toHaveLength(1);
    await expect(heading).toBeVisible();
    await expect(page.getByRole("heading", { name: "No must-haves found" })).toBeHidden();
  });
});

async function forceEdit(page: Page, text: string) {
  await resumeBox(page).evaluate((box) => box.removeAttribute("readonly"));
  await resumeBox(page).fill(text);
}

/** Lets a held check reach the server, and waits for the page to have the answer. */
async function release(page: Page, route: Route) {
  const finished = page.waitForEvent("requestfinished", (request) => request === route.request());
  await route.continue();
  await finished;
  // The page reads the body and updates after the request has finished.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 250)));
}
