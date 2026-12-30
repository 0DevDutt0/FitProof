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
          Your text is sent to Google or Groq, whose AI does the matching.{" "}
          <strong className="font-medium">Google&apos;s staff may read it</strong>
          , and Google may use it to improve its products.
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
