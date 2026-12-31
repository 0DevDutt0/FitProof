/**
 * What the fake Groq says about the built-in sample. It holds two things the app
 * must not believe: a quote that is not in the resume, and a requirement that is
 * not in the job post.
 */
export const SAMPLE_PERSON = "Priya Example";

export const SAMPLE_ANSWER = JSON.stringify({
  mustHaves: [
    {
      jobQuote: "4+ years of backend development",
      status: "partial",
      resumeQuote: "Backend Developer, Bluebird Logistics (made up), 2021 – 2025",
    },
    {
      jobQuote: "Strong TypeScript and Node.js",
      status: "covered",
      resumeQuote: "Built and maintained REST APIs in Node.js and TypeScript",
    },
    {
      jobQuote: "Experience designing PostgreSQL databases",
      status: "covered",
      resumeQuote: "Designed PostgreSQL tables and cut the slowest report from 90 seconds to 4",
    },
    { jobQuote: "Experience running Kubernetes in production", status: "missing", resumeQuote: null },
    // Invented proof: the resume says nothing about AWS.
    { jobQuote: "Experience with AWS", status: "covered", resumeQuote: "Deployed services on AWS" },
    {
      jobQuote: "Automated testing as part of your daily work",
      status: "covered",
      resumeQuote: "Wrote unit and integration tests with Jest",
    },
    {
      jobQuote: "Experience mentoring other developers",
      status: "partial",
      resumeQuote: "Wrote setup guides that new developers still use",
    },
    // Invented requirement: the job post never mentions Terraform.
    { jobQuote: "Experience with Terraform", status: "missing", resumeQuote: null },
  ],
});
