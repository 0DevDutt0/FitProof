import { CheckForm } from "@/components/check-form";

export default function Home() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="max-w-2xl">
        <p className="font-serif text-xl font-semibold text-brand">FitProof</p>
        <h1 className="mt-4 font-serif text-3xl leading-tight font-medium text-balance sm:text-4xl">
          See which must-haves your resume can prove
        </h1>
        <p className="mt-3 text-lg text-ink-soft">
          Paste a resume and a job post. Each match comes with the exact words
          from the resume. If there is no quote, it counts as missing.
        </p>
      </header>

      <main className="mt-8">
        <CheckForm />
      </main>

      <footer className="mt-12 border-t border-line pt-6 text-sm text-ink-soft">
        <p className="max-w-2xl">
          FitProof never saves your resume or job post. It saves how many
          must-haves matched, how long the check took, and a scrambled code
          that counts your checks and is deleted within about a day.
        </p>
      </footer>
    </div>
  );
}
