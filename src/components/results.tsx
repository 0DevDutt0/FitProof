import type { ReactNode, Ref } from "react";
import type { CheckedMustHave, CheckResult } from "@/lib/schemas";

type Status = CheckedMustHave["status"];

const STATUS: Record<Status, { label: string; color: string; icon: ReactNode }> = {
  covered: {
    label: "Covered",
    color: "text-covered",
    icon: (
      <>
        <circle cx="10" cy="10" r="9" fill="currentColor" />
        <path d="m6 10.5 2.8 2.8L14.2 7.5" stroke="white" strokeWidth="2" />
      </>
    ),
  },
  partial: {
    label: "Partly covered",
    color: "text-partial",
    icon: (
      <>
        <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="2" />
        <path d="M10 2a8 8 0 0 0 0 16Z" fill="currentColor" />
      </>
    ),
  },
  missing: {
    label: "Missing",
    color: "text-missing",
    icon: (
      <>
        <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="2" />
        <path d="M6.5 10h7" stroke="currentColor" strokeWidth="2" />
      </>
    ),
  },
};

export function Results({
  result: { mustHaves, rejected },
  headingRef,
}: {
  result: CheckResult;
  headingRef: Ref<HTMLHeadingElement>;
}) {
  const count = (status: Status) =>
    mustHaves.filter((item) => item.status === status).length;

  return (
    <section aria-labelledby="results-title" className="mt-12">
      <h2
        id="results-title"
        ref={headingRef}
        tabIndex={-1}
        className="scroll-mt-6 font-serif text-2xl font-medium sm:text-3xl"
      >
        {mustHaves.length === 0
          ? "No must-haves found"
          : `${count("covered")} of ${mustHaves.length} must-haves covered`}
      </h2>

      {mustHaves.length === 0 ? (
        <p className="mt-2 max-w-prose text-ink-soft">
          The AI did not find any requirements in the job post. Check that you
          pasted all of it.
        </p>
      ) : (
        <>
          <p className="mt-2 max-w-prose text-ink-soft">
            {count("partial")} partly covered, {count("missing")} missing. The
            quotes are checked word for word, but the AI can misjudge how well
            they fit, so read them yourself.
          </p>
          {rejected > 0 && (
            <p className="mt-2 max-w-prose text-ink-soft">
              The AI listed {rejected} more, but not in the job post&apos;s own
              words, so FitProof left {rejected === 1 ? "it" : "them"} out. This
              list may be incomplete.
            </p>
          )}
          <ul className="mt-6 divide-y divide-line border-y border-line">
            {mustHaves.map((item, index) => (
              <MustHave key={index} item={item} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function MustHave({ item }: { item: CheckedMustHave }) {
  const { label, color, icon } = STATUS[item.status];
  return (
    <li className="grid gap-x-6 gap-y-2 py-5 md:grid-cols-[9.5rem_1fr_1.4fr]">
      <p className={`flex items-center gap-2 self-start font-medium ${color}`}>
        <svg
          viewBox="0 0 20 20"
          fill="none"
          aria-hidden="true"
          className="size-5 shrink-0"
        >
          {icon}
        </svg>
        {label}
      </p>
      <h3 className="font-medium wrap-anywhere">{item.jobQuote}</h3>
      {item.resumeQuote === null ? (
        <p className="text-ink-soft">No proof found in the resume.</p>
      ) : (
        <blockquote className="border-l-2 border-field pl-4 font-serif text-lg leading-snug wrap-anywhere text-pretty whitespace-pre-line">
          {item.resumeQuote}
        </blockquote>
      )}
    </li>
  );
}
