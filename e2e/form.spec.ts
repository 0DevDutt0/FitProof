import { SAMPLE } from "../src/lib/sample";
import {
  confirmBox,
  expect,
  jobPostBox,
  openPage,
  problem,
  results,
  resumeBox,
  sampleButton,
  submitButton,
  test,
} from "./support/fixtures";

test("the first page is an empty form with the privacy notes", async ({ page }) => {
  await openPage(page);

  await expect(page).toHaveTitle("FitProof: check a resume against a job post");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "See which must-haves your resume can prove",
  );
  await expect(resumeBox(page)).toHaveValue("");
  await expect(jobPostBox(page)).toHaveValue("");
  await expect(confirmBox(page)).not.toBeChecked();
  await expect(submitButton(page)).toHaveText("Check the match");
  await expect(page.getByText("0 of 12,000 characters")).toBeVisible();
  await expect(page.getByText("0 of 8,000 characters")).toBeVisible();
  await expect(results(page)).toBeHidden();
  await expect(problem(page)).toBeHidden();

  // Before anything is pasted: who gets it, how long it may be kept, what is saved.
  const note = page.getByRole("region", { name: "Please don't paste private details" });
  await expect(note).toContainText("Your text is sent to Groq");
  await expect(note).toContainText("may store it in the US for up to 30 days");
  const storage = page.getByRole("contentinfo");
  await expect(storage).toContainText("Never saved. That goes for the resume, the job post and the quotes.");
  await expect(storage).toContainText("deleted after about 30 days");
  await expect(storage).toContainText("pseudonymous, not anonymous");
});

test("an empty form explains each problem and sends nothing", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (request) => sent.push(request.method()));
  await openPage(page);

  await submitButton(page).click();

  await expect(resumeBox(page)).toBeFocused();
  await expect(resumeBox(page)).toHaveAttribute("aria-invalid", "true");
  await expect(resumeBox(page)).toHaveAccessibleDescription(/Please paste your resume\./);
  await expect(jobPostBox(page)).toHaveAccessibleDescription(/Please paste your job post\./);
  await expect(confirmBox(page)).toHaveAccessibleDescription(
    "Please tick the box to confirm before checking.",
  );
  expect(sent).not.toContain("POST");

  // Typing in a field removes its own message and leaves the others.
  await resumeBox(page).fill("Made-up resume");
  await expect(page.getByText("Please paste your resume.")).toBeHidden();
  await expect(page.getByText("Please paste your job post.")).toBeVisible();
});

test("a text over its limit is counted and refused", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (request) => sent.push(request.method()));
  await openPage(page);

  await resumeBox(page).fill("a".repeat(12_001));
  await jobPostBox(page).fill("b".repeat(8_001));
  await confirmBox(page).check();
  await expect(page.getByText("12,001 of 12,000 characters")).toBeVisible();
  await expect(page.getByText("8,001 of 8,000 characters")).toBeVisible();
  await submitButton(page).click();

  await expect(page.getByText("Your resume is over 12,000 characters.")).toBeVisible();
  await expect(page.getByText("Your job post is over 8,000 characters.")).toBeVisible();
  expect(sent).not.toContain("POST");
});

test.describe("the sample button", () => {
  test("fills empty boxes without asking", async ({ page }) => {
    const questions: string[] = [];
    page.on("dialog", (dialog) => {
      questions.push(dialog.message());
      void dialog.dismiss();
    });
    await openPage(page);

    await sampleButton(page).click();

    await expect(resumeBox(page)).toHaveValue(SAMPLE.resume);
    await expect(jobPostBox(page)).toHaveValue(SAMPLE.jobPost);
    await expect(page.getByText("Sample added. Tick the box, then check the match.")).toBeVisible();
    await expect(confirmBox(page)).not.toBeChecked();
    // Loading it again replaces nothing of the visitor's own.
    await sampleButton(page).click();
    expect(questions).toEqual([]);
  });

  for (const [box, locate] of [["resume", resumeBox], ["job post", jobPostBox]] as const) {
    test(`asks before it replaces the visitor's own ${box}`, async ({ page }) => {
      const questions: string[] = [];
      let answer: "accept" | "dismiss" = "dismiss";
      page.on("dialog", (dialog) => {
        questions.push(dialog.message());
        void dialog[answer]();
      });
      await openPage(page);
      await locate(page).fill("My own made-up text");

      await sampleButton(page).click();
      await expect(locate(page)).toHaveValue("My own made-up text");

      answer = "accept";
      await sampleButton(page).click();
      await expect(resumeBox(page)).toHaveValue(SAMPLE.resume);
      await expect(jobPostBox(page)).toHaveValue(SAMPLE.jobPost);
      expect(questions).toEqual([
        "Replace the text you pasted with the sample?",
        "Replace the text you pasted with the sample?",
      ]);
    });
  }
});
