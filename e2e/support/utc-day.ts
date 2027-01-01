/**
 * The app counts checks per UTC day. A test that counts them must begin and end
 * within one day, or its checks are split between two counters.
 */
const DAY_MS = 86_400_000;

/** How long to wait before starting something that takes up to `neededMs`. */
export function msUntilSafeFromMidnight(now: number, neededMs: number): number {
  const left = DAY_MS - (now % DAY_MS);
  // A second past midnight, because a timer can fire a moment early.
  return left > neededMs ? 0 : left + 1_000;
}
