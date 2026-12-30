import type { ReactNode } from "react";

/** The tests of src/lib/store.ts compare this text with what is really saved. */
export function StorageNote() {
  return (
    <section aria-labelledby="storage-title">
      <h2 id="storage-title" className="font-serif text-lg font-medium text-ink">
        What FitProof saves
      </h2>
      <dl className="mt-3 space-y-3">
        <Item term="Your text">
          Never saved. That goes for the resume, the job post and the quotes.
        </Item>
        <Item term="Each finished check">
          The date and time, which AI service answered, how many must-haves were
          covered, partly covered or missing, how long the check took, and for
          each call to an AI service: which one, how long it took and whether it
          worked. This record has no IP address or visitor code in it, and is
          deleted after about 30 days.
        </Item>
        <Item term="Your daily limit">
          How many checks you have used today, next to a code made from your IP
          address, the date and a secret key. The address itself is not saved.
          The code is pseudonymous, not anonymous: someone with the key could
          test whether it belongs to an address they already know. It is deleted
          soon after midnight UTC.
        </Item>
      </dl>
    </section>
  );
}

function Item({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="gap-x-6 md:grid md:grid-cols-[9.5rem_1fr]">
      <dt className="font-medium">{term}</dt>
      <dd className="max-w-prose">{children}</dd>
    </div>
  );
}
