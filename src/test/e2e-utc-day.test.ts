import { expect, it } from "vitest";
import { msUntilSafeFromMidnight } from "../../e2e/support/utc-day";

const MIDNIGHT = Date.parse("2027-01-02T00:00:00.000Z");
const NEEDED = 35_000;

it.each([
  ["at noon", 12 * 3_600_000],
  ["just after midnight", 24 * 3_600_000],
  ["with a little more than enough time left", NEEDED + 1],
])("does not wait %s", (_, left) => {
  expect(msUntilSafeFromMidnight(MIDNIGHT - left, NEEDED)).toBe(0);
});

it.each([NEEDED, 10_000, 1])("waits into the next day when %i ms are left", (left) => {
  const now = MIDNIGHT - left;

  const wait = msUntilSafeFromMidnight(now, NEEDED);

  expect(new Date(now + wait).toISOString()).toBe("2027-01-02T00:00:01.000Z");
});
