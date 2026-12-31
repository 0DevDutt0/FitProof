/**
 * Widths of a phone, a tablet and a desktop, in desktop browser engines. This is
 * not a test on real devices: no touch, no on-screen keyboard.
 */
import type { Page } from "@playwright/test";
import {
  confirmBox,
  expect,
  fillForm,
  jobPostBox,
  openPage,
  results,
  resumeBox,
  sampleButton,
  submitButton,
  test,
} from "./support/fixtures";

for (const [width, height, columns] of [
  [375, 812, 1],
  [768, 1024, 2],
  [1440, 900, 2],
] as const) {
  test.describe(`${width}px wide`, () => {
    test.use({ viewport: { width, height } });

    test(`shows the form in ${columns} column(s) and the result without sideways scrolling`, async ({
      page,
    }, testInfo) => {
      await openPage(page);
      await expectNoSidewaysScroll(page);

      const resume = (await resumeBox(page).boundingBox())!;
      const jobPost = (await jobPostBox(page).boundingBox())!;
      if (columns === 1) {
        expect(jobPost.y).toBeGreaterThan(resume.y + resume.height);
      } else {
        expect(jobPost.y).toBe(resume.y);
        expect(jobPost.x).toBeGreaterThan(resume.x + resume.width);
      }
      for (const control of [sampleButton(page), submitButton(page), confirmBox(page).locator("..")]) {
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await page.screenshot({ path: testInfo.outputPath(`${width}-form.png`), fullPage: true });

      await sampleButton(page).click();
      await confirmBox(page).check();
      await submitButton(page).click();
      await expect(results(page)).toBeVisible();
      await expectNoSidewaysScroll(page);
      await page.screenshot({ path: testInfo.outputPath(`${width}-result.png`), fullPage: true });
    });

    test("wraps very long words in quotes and requirements", async ({ page, groqCase }) => {
      const word = "Kubernetes".repeat(30);
      const check = await groqCase({
        answer: JSON.stringify({
          mustHaves: [{ jobQuote: word, status: "covered", resumeQuote: word }],
        }),
      });
      await openPage(page);
      await fillForm(page, { resume: `${check.id}\n${word}`, jobPost: word });

      await submitButton(page).click();

      await expect(results(page).getByRole("blockquote")).toHaveText(word);
      await expectNoSidewaysScroll(page);
    });
  });
}

async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}
