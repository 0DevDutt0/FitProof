/** For the "Try a sample" button. The person and the companies are made up. */
export const SAMPLE = {
  resume: `Sample resume (made up)

Priya Example
Backend developer

EXPERIENCE

Backend Developer, Bluebird Logistics (made up), 2021 – 2025
- Built and maintained REST APIs in Node.js and TypeScript, used by 40 warehouse sites
- Designed PostgreSQL tables and cut the slowest report from 90 seconds to 4
- Wrote unit and integration tests with Jest and reviewed teammates' pull requests
- Packaged services with Docker for local development

Junior Developer, Papertrail Studio (made up), 2019 – 2021
- Built internal tools in JavaScript and fixed bugs reported by the support team
- Wrote setup guides that new developers still use

EDUCATION
BSc in Computer Science, 2019

SKILLS
TypeScript, JavaScript, Node.js, PostgreSQL, Docker, Git, Jest`,
  jobPost: `Sample job post (made up)

Backend Engineer, Northwind Parcel (made up)

We help small shops ship parcels. You will join a team of six and look after the services behind our tracking page.

What you must have
- 4+ years of backend development
- Strong TypeScript and Node.js
- Experience designing PostgreSQL databases
- Experience running Kubernetes in production
- Experience with AWS
- Automated testing as part of your daily work
- Experience mentoring other developers

Nice to have
- Go
- Experience in logistics

What we offer
- Remote work and a yearly learning budget`,
};

/** True when loading the sample would replace something the visitor wrote. */
export function replacesOwnText(texts: { resume: string; jobPost: string }): boolean {
  return (["resume", "jobPost"] as const).some((field) => {
    const text = texts[field].trim();
    return text !== "" && text !== SAMPLE[field];
  });
}
