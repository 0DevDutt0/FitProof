"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { PrivacyNote } from "@/components/privacy-note";
import { Results } from "@/components/results";
import { requestCheck } from "@/lib/request-check";
import { SAMPLE } from "@/lib/sample";
import {
  JOB_POST_MAX_CHARS,
  RESUME_MAX_CHARS,
  checkRequestSchema,
  type CheckResult,
} from "@/lib/schemas";

type Field = "resume" | "jobPost" | "confirmed";
type Outcome =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "done"; result: CheckResult }
  | { state: "failed"; problem: string };

export function CheckForm() {
  const [resume, setResume] = useState("");
  const [jobPost, setJobPost] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [outcome, setOutcome] = useState<Outcome>({ state: "idle" });
  const [notice, setNotice] = useState("");
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const checking = outcome.state === "checking";

  // Bring the results into view, for keyboard and screen reader users too.
  useEffect(() => {
    if (outcome.state === "done") resultsHeading.current?.focus();
  }, [outcome]);

  function clearError(field: Field) {
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function loadSample() {
    const pasted = (resume || jobPost) && resume !== SAMPLE.resume;
    if (pasted && !window.confirm("Replace the text you pasted with the sample?")) {
      return;
    }
    setResume(SAMPLE.resume);
    setJobPost(SAMPLE.jobPost);
    setErrors({});
    setOutcome({ state: "idle" });
    setNotice("Sample added. Tick the box, then check the match.");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checking) return;
    setNotice("");

    const input = checkRequestSchema.safeParse({ resume, jobPost, confirmed });
    if (!input.success) {
      const found: Partial<Record<Field, string>> = {};
      for (const { path, message } of input.error.issues) {
        found[path[0] as Field] ??= message;
      }
      setErrors(found);
      setOutcome({ state: "idle" });
      const first = (["resume", "jobPost", "confirmed"] as const).find(
        (field) => found[field],
      );
      if (first) document.getElementById(first)?.focus();
      return;
    }

    setErrors({});
    setOutcome({ state: "checking" });
    const answer = await requestCheck(input.data);
    setOutcome(
      "result" in answer
        ? { state: "done", result: answer.result }
        : { state: "failed", problem: answer.problem },
    );
  }

  return (
    <>
      <form onSubmit={submit} noValidate>
        <PrivacyNote />

        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            type="button"
            onClick={loadSample}
            disabled={checking}
            className="min-h-11 cursor-pointer rounded border border-brand bg-surface px-4 font-medium text-brand transition-colors hover:bg-tint disabled:cursor-not-allowed disabled:opacity-60"
          >
            Try a sample
          </button>
          <p role="status" className="text-ink-soft">
            {notice || "Uses a made-up resume and job post."}
          </p>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <PasteBox
            id="resume"
            label="Resume"
            max={RESUME_MAX_CHARS}
            value={resume}
            error={errors.resume}
            disabled={checking}
            onChange={(value) => {
              setResume(value);
              clearError("resume");
            }}
          />
          <PasteBox
            id="jobPost"
            label="Job post"
            max={JOB_POST_MAX_CHARS}
            value={jobPost}
            error={errors.jobPost}
            disabled={checking}
            onChange={(value) => {
              setJobPost(value);
              clearError("jobPost");
            }}
          />
        </div>

        <div className="mt-6">
          <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
            <input
              id="confirmed"
              type="checkbox"
              checked={confirmed}
              disabled={checking}
              aria-invalid={errors.confirmed ? true : undefined}
              aria-describedby={errors.confirmed ? "confirmed-error" : undefined}
              onChange={(event) => {
                setConfirmed(event.target.checked);
                clearError("confirmed");
              }}
              className="mt-0.5 size-5 shrink-0 cursor-pointer accent-brand"
            />
            <span>
              I am 18 or older, and I have removed private details from the
              text.
            </span>
          </label>
          <FieldError id="confirmed-error" message={errors.confirmed} />
        </div>

        <button
          type="submit"
          aria-disabled={checking}
          className="mt-4 inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-3 rounded bg-brand px-6 text-lg font-medium text-white transition-colors hover:bg-brand-dark aria-disabled:cursor-progress aria-disabled:bg-ink-soft sm:w-auto"
        >
          {checking && (
            <span
              aria-hidden="true"
              className="size-5 rounded-full border-2 border-white border-t-transparent motion-safe:animate-spin"
            />
          )}
          {checking ? "Checking…" : "Check the match"}
        </button>
      </form>

      <p role="status" className="mt-4 text-ink-soft">
        {checking &&
          "Finding the must-haves and checking every quote. This usually takes a few seconds, but can take up to a minute."}
      </p>

      {outcome.state === "failed" && (
        <div
          role="alert"
          className="mt-6 border-l-4 border-missing bg-surface p-4"
        >
          <p className="font-medium text-missing">The check did not finish</p>
          <p className="mt-1">{outcome.problem}</p>
        </div>
      )}

      {outcome.state === "done" && (
        <Results result={outcome.result} headingRef={resultsHeading} />
      )}
    </>
  );
}

function PasteBox(props: {
  id: Field;
  label: string;
  max: number;
  value: string;
  error: string | undefined;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const { id, label, max, value, error, disabled, onChange } = props;
  const length = value.trim().length;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-lg font-medium">
          {label}
        </label>
        <p
          id={`${id}-count`}
          className={`text-sm tabular-nums ${length > max ? "font-medium text-missing" : "text-ink-soft"}`}
        >
          {length.toLocaleString("en-US")} of {max.toLocaleString("en-US")}{" "}
          characters
        </p>
      </div>
      <textarea
        id={id}
        value={value}
        readOnly={disabled}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-count${error ? ` ${id}-error` : ""}`}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 block h-56 w-full resize-y rounded border border-field bg-surface p-3 text-base leading-relaxed read-only:bg-tint aria-invalid:border-2 aria-invalid:border-missing md:h-80"
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-2 font-medium text-missing">
      {message}
    </p>
  );
}
