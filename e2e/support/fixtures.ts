/** What every browser test starts with. */
import { createHmac, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Page, type Route } from "@playwright/test";
import { MongoClient, type Db } from "mongodb";
import type { GroqRequest, Reply } from "./fake-groq";
import { APP_URL, GROQ_URL, MONGO_URI } from "./settings";
import { msUntilSafeFromMidnight } from "./utc-day";

type Fixtures = {
  /** Plays the address our proxy would report. Each test is its own visitor. */
  visitor: string;
  /** For the one test that visits another website. */
  otherSites: boolean;
  groqCase: (...replies: Reply[]) => Promise<GroqCase>;
  /** Today's counter for this test's visitor, as the app stores it. 0 when there is none. */
  countChecks: () => Promise<number>;
};

export type GroqCase = {
  /** Put this in a pasted text, so that the fake Groq gives these replies. */
  id: string;
  resume: string;
  jobPost: string;
  /** What has reached the fake Groq with this id. */
  requests: () => Promise<GroqRequest[]>;
};

export const test = base.extend<Fixtures, { db: Db }>({
  db: [
    async ({}, provide) => {
      const client = new MongoClient(MONGO_URI);
      await provide(client.db("fitproof"));
      await client.close();
    },
    { scope: "worker" },
  ],
  visitor: async ({}, provide) => {
    await provide(`e2e-${randomUUID()}`);
  },
  otherSites: false,
  extraHTTPHeaders: async ({ visitor }, provide) => {
    await provide({
      "x-proxy-secret": process.env.E2E_PROXY_SECRET!,
      "x-visitor-ip": visitor,
    });
  },
  groqCase: async ({}, provide) => {
    await provide(async (...replies) => {
      const letters = randomUUID().replace(/-/g, "").replace(/\d/g, (d) => "ghijklmnop"[Number(d)]!);
      const id = `case-${letters}`;
      const url = `${GROQ_URL}/__cases/${id}`;
      await fetch(url, { method: "PUT", body: JSON.stringify(replies) });
      return {
        id,
        resume: `Made-up resume ${id}\nBuilt payment APIs in Go for a made-up shop.`,
        jobPost: "Made-up job post\nMust know Go\nMust know Rust",
        requests: async () => (await fetch(url)).json() as Promise<GroqRequest[]>,
      };
    });
  },
  // A test that counts checks starts far enough from midnight UTC to stay within
  // one day. Close to midnight it first waits for the new day.
  countChecks: async ({ db, visitor }, provide, testInfo) => {
    const wait = msUntilSafeFromMidnight(Date.now(), testInfo.timeout + 5_000);
    if (wait > 0) {
      // The wait is not part of the test's own time. 0 means there is no limit.
      if (testInfo.timeout > 0) testInfo.setTimeout(testInfo.timeout + wait);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    await provide(async () => {
      const day = new Date().toISOString().slice(0, 10);
      const code = createHmac("sha256", process.env.E2E_IP_HASH_SECRET!)
        .update(`${day} ${visitor}`)
        .digest("hex");
      const visit = await db.collection<{ _id: string; count: number }>("visits").findOne({
        _id: `${day}:${code}`,
      });
      return visit?.count ?? 0;
    });
  },
  // On every page: no script errors, nothing blocked by our security policy, and
  // nothing sent anywhere but to the app.
  page: async ({ page, otherSites }, provide) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(`Script error: ${error.message}`));
    page.on("console", (message) => {
      const text = message.text();
      if (/content.security.policy/i.test(text)) problems.push(text);
    });
    page.on("request", (request) => {
      const { protocol, origin } = new URL(request.url());
      if (!otherSites && protocol.startsWith("http") && origin !== APP_URL) {
        problems.push(`Request to ${origin}`);
      }
    });
    await provide(page);
    expect(problems).toEqual([]);
  },
});

export { expect };

/** The reply that goes with a GroqCase's two texts: Go is proven, Rust is not. */
export const GO_ANSWER: Reply = {
  answer: JSON.stringify({
    mustHaves: [
      { jobQuote: "Must know Go", status: "covered", resumeQuote: "Built payment APIs in Go" },
      { jobQuote: "Must know Rust", status: "missing", resumeQuote: null },
    ],
  }),
};

export const resumeBox = (page: Page) => page.getByRole("textbox", { name: "Resume" });
export const jobPostBox = (page: Page) => page.getByRole("textbox", { name: "Job post" });
export const confirmBox = (page: Page) => page.getByRole("checkbox", { name: /I am 18 or older/ });
export const submitButton = (page: Page) => page.locator("button[type=submit]");
export const sampleButton = (page: Page) => page.getByRole("button", { name: "Try a sample" });
export const results = (page: Page) => page.getByRole("region", { name: /must-haves/ });
/** Next.js adds an empty alert of its own, so ours is found by its title. */
export const problem = (page: Page) =>
  page.getByRole("alert").filter({ hasText: "The check did not finish" });
export const outdatedNotice = (page: Page) =>
  page.getByText("The text has changed, so the last check no longer applies.");

/** Opens the page and waits until it reacts to input. */
export async function openPage(page: Page) {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
}

export async function fillForm(page: Page, texts: { resume: string; jobPost: string }) {
  await resumeBox(page).fill(texts.resume);
  await jobPostBox(page).fill(texts.jobPost);
  await confirmBox(page).check();
}

/** Keeps each check in the browser until the test lets it go to the server. */
export async function holdChecks(page: Page): Promise<Route[]> {
  const held: Route[] = [];
  await page.route("**/api/check", (route) => {
    held.push(route);
  });
  return held;
}

/** WCAG 2.0 to 2.2, levels A and AA, as far as axe can test them. */
export async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
}
