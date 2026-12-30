import { describe, expect, test } from "vitest";
import { EMPTY_CHECK, updateCheck, type CheckEvent } from "@/lib/check-state";
import { SAMPLE } from "@/lib/sample";
import type { CheckRequest, CheckResult } from "@/lib/schemas";

const request: CheckRequest = {
  resume: "Built APIs in Go",
  jobPost: "Must know Go",
  confirmed: true,
};
const result: CheckResult = {
  mustHaves: [{ jobQuote: "Go", status: "covered", resumeQuote: "Built APIs in Go" }],
  rejected: 0,
};
const sent: CheckEvent = { type: "sent", request };
const answered: CheckEvent = { type: "answered", request, answer: { result } };
const failed: CheckEvent = { type: "answered", request, answer: { problem: "No luck." } };

/** Plays the events in order, starting with both texts filled in. */
function play(...events: CheckEvent[]) {
  return events.reduce(updateCheck, {
    ...EMPTY_CHECK,
    resume: request.resume,
    jobPost: request.jobPost,
  });
}

test("shows that a check is running, then its result or problem", () => {
  expect(play(sent).outcome.state).toBe("checking");
  expect(play(sent, answered).outcome).toEqual({ state: "done", result });
  expect(play(sent, failed).outcome).toEqual({ state: "failed", problem: "No luck." });
});

describe.each(["resume", "jobPost"] as const)("editing the %s", (field) => {
  const edited: CheckEvent = { type: "edited", field, text: "Something else" };

  test("changes only that text", () => {
    const { resume, jobPost } = play(edited);
    expect({ resume, jobPost }).toEqual({
      resume: request.resume,
      jobPost: request.jobPost,
      [field]: "Something else",
    });
  });

  test("removes the old result at once", () => {
    expect(play(sent, answered, edited).outcome).toEqual({ state: "outdated" });
  });

  test("removes an old problem", () => {
    expect(play(sent, failed, edited).outcome).toEqual({ state: "idle" });
  });

  test("ends a running check, and ignores its late answer", () => {
    expect(play(sent, edited).outcome).toEqual({ state: "outdated" });
    expect(play(sent, edited, answered).outcome).toEqual({ state: "outdated" });
    expect(play(sent, edited, failed).outcome).toEqual({ state: "outdated" });
  });

  test("a late answer cannot replace a newer check", () => {
    const newer = { ...request, [field]: "Something else" };
    const state = play(sent, edited, { type: "sent", request: newer }, answered);
    expect(state.outcome).toEqual({ state: "checking", request: newer });
    expect(
      updateCheck(state, { type: "answered", request: newer, answer: { result } }).outcome,
    ).toEqual({ state: "done", result });
  });

  test("spaces at either end change nothing, because they are never sent", () => {
    const text = `  ${request[field]}\n`;
    const state = play(sent, answered, { type: "edited", field, text });
    expect(state[field]).toBe(text);
    expect(state.outcome).toEqual({ state: "done", result });
  });
});

describe("loading the sample", () => {
  const loaded: CheckEvent = { type: "sampleLoaded" };

  test("replaces both texts and removes the old result", () => {
    expect(play(sent, answered, loaded)).toEqual({
      ...SAMPLE,
      outcome: { state: "idle" },
    });
  });

  test("ignores the late answer of a check that was running", () => {
    expect(play(sent, loaded, answered).outcome).toEqual({ state: "idle" });
  });
});

test("a form with mistakes in it removes the old result", () => {
  expect(play(sent, answered, { type: "refused" }).outcome).toEqual({ state: "idle" });
});
