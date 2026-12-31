import type { Locator } from "@playwright/test";
import {
  confirmBox,
  expect,
  expectNoAxeViolations,
  fillForm,
  holdChecks,
  jobPostBox,
  openPage,
  problem,
  resumeBox,
  sampleButton,
  submitButton,
  test,
} from "./support/fixtures";

test("axe finds nothing on the empty form, or on its error messages", async ({ page }) => {
  await openPage(page);
  await expectNoAxeViolations(page);

  await submitButton(page).click();
  await expect(page.getByText("Please paste your resume.")).toBeVisible();
  await expectNoAxeViolations(page);
});

test("axe finds nothing while checking, or on the result", async ({ page }) => {
  const held = await holdChecks(page);
  await openPage(page);
  await sampleButton(page).click();
  await confirmBox(page).check();
  await submitButton(page).click();
  await expect(submitButton(page)).toHaveText("Checking…");
  await expectNoAxeViolations(page);

  await held[0]!.continue();
  await expect(page.getByRole("heading", { name: "3 of 7 must-haves covered" })).toBeVisible();
  await expectNoAxeViolations(page);
});

test("axe finds nothing on a failed check", async ({ page, groqCase }) => {
  const check = await groqCase({ status: 500 });
  await openPage(page);
  await fillForm(page, check);
  await submitButton(page).click();
  await expect(problem(page)).toBeVisible();
  await expectNoAxeViolations(page);
});

test("a whole check works with the keyboard alone, with visible focus", async ({ page }) => {
  await openPage(page);

  async function tabTo(target: Locator) {
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
    await expect(target).toHaveCSS("outline-style", "solid");
    await expect(target).toHaveCSS("outline-width", "3px");
  }

  await tabTo(sampleButton(page));
  await page.keyboard.press("Enter");
  await expect(resumeBox(page)).not.toHaveValue("");
  await tabTo(resumeBox(page));
  await tabTo(jobPostBox(page));
  await tabTo(confirmBox(page));
  await page.keyboard.press("Space");
  await expect(confirmBox(page)).toBeChecked();
  await tabTo(submitButton(page));
  await page.keyboard.press("Enter");

  // Focus moves to the result, so it is read out and scrolled into view.
  const heading = page.getByRole("heading", { name: "3 of 7 must-haves covered" });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
});

test("the spinner stands still for visitors who ask for less motion", async ({ page }) => {
  await holdChecks(page);
  await openPage(page);
  await sampleButton(page).click();
  await confirmBox(page).check();
  await submitButton(page).click();
  const spinner = submitButton(page).locator("span[aria-hidden=true]");

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(spinner).not.toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(spinner).toHaveCSS("animation-name", "none");
});
