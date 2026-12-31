import { readFileSync } from "node:fs";
import { SERVER_LOG } from "./support/settings";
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
} from "./support/fixtures";

test("contact details are removed before the text leaves for Groq", async ({ page, groqCase }) => {
  const check = await groqCase(GO_ANSWER);
  const contact = "pat.example@mail.example, +1 202 555 0143, https://pat.example/cv";
  await openPage(page);
  await fillForm(page, {
    resume: `${check.resume}\n${contact}`,
    jobPost: `${check.jobPost}\nApply to jobs@shop.example`,
  });

  await submitButton(page).click();
  await expect(results(page)).toBeVisible();

  const [sent] = await check.requests();
  expect(sent!.body).toContain("Built payment APIs in Go");
  expect(sent!.body).toContain("[***]");
  for (const detail of ["pat.example", "555 0143", "jobs@shop.example"]) {
    expect(sent!.body).not.toContain(detail);
  }
});

for (const [outcome, reply] of [
  ["a finished check", GO_ANSWER],
  ["a failed one", { status: 500 }],
] as const) {
  test(`no pasted text is saved, logged or left in the browser after ${outcome}`, async ({
    page,
    context,
    groqCase,
    db,
    visitor,
  }) => {
    const check = await groqCase(reply);
    await openPage(page);
    await fillForm(page, check);
    await submitButton(page).click();
    await expect(results(page).or(problem(page))).toBeVisible();

    // The check did reach the database, so the search below has something to search.
    expect(await checksCounted(db, visitor)).toBe(1);
    const stored: unknown[] = [];
    for (const { name } of await db.listCollections().toArray()) {
      stored.push(...(await db.collection(name).find().toArray()));
    }
    const kept = JSON.stringify(stored) + readFileSync(SERVER_LOG, "utf8");
    for (const pasted of [check.id, "payment APIs", "Must know", visitor]) {
      expect(kept).not.toContain(pasted);
    }

    // Nothing in the browser either, so the next person at this computer finds nothing.
    const browser = await page.evaluate(async () => ({
      local: localStorage.length,
      session: sessionStorage.length,
      databases: (await indexedDB.databases()).length,
    }));
    expect(browser).toEqual({ local: 0, session: 0, databases: 0 });
    expect(await context.cookies()).toEqual([]);
  });
}

test("a saved run holds only what the page says it holds", async ({ page, groqCase, db }) => {
  const check = await groqCase(GO_ANSWER);
  await openPage(page);
  await fillForm(page, check);
  await submitButton(page).click();
  await expect(results(page)).toBeVisible();

  const runs = await db.collection("runs").find().toArray();
  expect(runs.length).toBeGreaterThan(0);
  for (const run of runs) {
    expect(Object.keys(run).sort()).toEqual(["_id", "calls", "counts", "createdAt", "provider", "totalMs"]);
  }
});

test("markup in a pasted text is shown as text and never run", async ({ page, groqCase }) => {
  const markup = '<img src="x" onerror="alert(1)">Built payment APIs in Go';
  const check = await groqCase({
    answer: JSON.stringify({
      mustHaves: [{ jobQuote: "Must know Go", status: "covered", resumeQuote: markup }],
    }),
  });
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  await openPage(page);
  await fillForm(page, { resume: `${check.id}\n${markup}`, jobPost: check.jobPost });

  await submitButton(page).click();

  await expect(results(page).getByRole("blockquote")).toHaveText(markup);
  await expect(results(page).locator("img")).toHaveCount(0);
  expect(dialogs).toEqual([]);
});
