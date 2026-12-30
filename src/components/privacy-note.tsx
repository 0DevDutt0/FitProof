export function PrivacyNote() {
  return (
    <section
      aria-labelledby="privacy-title"
      className="border-l-4 border-brand bg-tint p-4 sm:p-5"
    >
      <h2 id="privacy-title" className="font-medium">
        Please don&apos;t paste private details
      </h2>
      <div className="mt-1 grid gap-x-8 gap-y-2 md:grid-cols-2">
        <p>
          Your text is sent to Groq, whose AI does the matching. Groq doesn&apos;t
          train AI on it and normally doesn&apos;t keep it, but{" "}
          <strong className="font-medium">
            may store it in the US for up to 30 days
          </strong>{" "}
          to fix faults or look into misuse, or longer if the law requires it.
        </p>
        <p>
          Remove names, addresses and anything confidential first. FitProof takes
          out email addresses, links and most phone numbers, but it can miss
          some.
        </p>
      </div>
    </section>
  );
}
