# FitProof plan

FitProof checks a pasted resume against a pasted job post. It lists the job's
must-haves as covered, partly covered or missing. Covered and partly covered
need an exact quote from the resume. No quote means missing.

## Current state

| Step | What | Status |
|---|---|---|
| 1 | Project setup, types, Zod schemas | Merged |
| 2 | Matching logic and quote check | Merged |
| 3 | AI calls and retry. Gemini was removed in step 5 | Merged |
| 4 | API route, limits, MongoDB | Merged |
| 5 | The page, the review fixes, Groq as the only AI service | Merged |
| 6 | Playwright end-to-end test, GitHub Actions | Not started |
| 7 | Evaluation script | Not started |
| 8 | README | Not started |
| 9 | Deployment to Netlify Free | Only when the owner says the project is finished |

Work stops after each step for review. What is stored, how the API is protected and
what is not finished are in `docs/security-and-privacy.md`.

## How it works

1. The browser sends the resume and job post to `POST /api/check`.
2. Requests from other websites and requests that are too big or invalid are
   refused. Then the visitor's daily check is counted.
3. Email addresses, links and most phone numbers are removed.
4. Groq (`openai/gpt-oss-120b`) lists the must-haves with quotes. An invalid answer
   gets one more try. If Groq is down or its free limit is used up, the page says that
   FitProof is temporarily unavailable.
5. Code checks every quote. A must-have that is not in the job post is left out, and
   the page says how many were. If all of them are, the answer counts as invalid.
   One without a real resume quote is marked missing.
6. MongoDB stores counts, provider and timings for 30 days. It never stores pasted
   text.
7. If the visitor edits either text, the result disappears. A late answer to an old
   text is ignored.

## Decisions

- **Must-haves use the job post's own words.** The model may not write its own
  skill names, because code could not check them.
- **Only Groq gets resumes and job posts.** There is no second AI service and no
  fallback. Google's terms for free Gemini keys don't allow personal information.
- **The page tells visitors** that the text goes to Groq and how long Groq may keep it.
  They confirm they are 18 or older and have removed private details.
- **One exception to "only results and timings":** the daily limit needs a counter
  and a code made from the IP address and the date. The code is pseudonymous, not
  anonymous. Both expire at midnight UTC.
- **Run records are deleted after 30 days** by MongoDB, in the background.
- **The visitor's address counts only with a secret** that our own proxy adds. Anyone
  can send headers, so without it nobody is told apart.
- **Atlas may accept every address (`0.0.0.0/0`), but only once the app has its own
  database user with the small role.** On 2026-12-30 it did not: the app logs in as an
  Atlas administrator. The network must stay closed until that is fixed.
- **If the database is down, checks stop,** because the limit can't be counted.

## Limits

| What | Limit |
|---|---|
| Resume | 12,000 characters |
| Job post | 8,000 characters |
| Request | 121,000 bytes |
| Checks per visitor | 10 a day |
| Run records | 30 days |
| Model calls per check | 2 at most, 12 seconds each |
| Netlify function | 60 seconds |
| Groq free plan (seen on 2026-12-30) | 8,000 tokens a minute, 100 requests a day, and 200,000 tokens a day on its public page |

A full-length check uses about 6,500 Groq tokens (measured), so the whole site can do
about one a minute and 30 a day.

## Deployment checklist

Not to be started until the owner says the project is finished.

- [ ] **Give the app its own database user** with the six-right role. The steps are in
      `docs/security-and-privacy.md`. `scripts/check-database-user.mjs` must print OK.
- [ ] Only after that: add `0.0.0.0/0` in Atlas, and turn on the alerts for connections
      and storage size.
- [ ] **Add the trusted proxy,** a Netlify edge function in front of `/api/check`.
      `docs/security-and-privacy.md` lists what it must do. Without it, all visitors
      share one daily limit and only Groq is used.
- [ ] Set `GROQ_API_KEY`, `MONGODB_URI`, `IP_HASH_SECRET` and `PROXY_SECRET` on Netlify.
      Use new secrets, not the ones from the laptop.
- [ ] Turn on Zero Data Retention in the Groq console, and confirm that the free
      plan offers it. Change the text on the page only after seeing it on.
- [ ] Add a privacy policy.
- [ ] **On the live site, confirm** what Netlify does not document:
  - a normal check works. If it fails with `wrong_origin`, the address in
    `x-forwarded-host` is not the public one
  - fake `x-visitor-ip` and `x-proxy-secret` headers change nothing, also when calling
    `/.netlify/functions/...` directly
  - two networks get separate daily limits
  - the security headers arrive on the page and on `/api/check`
- [ ] Check that no paid plan or card is needed at any point.
- [ ] Put the live link in the README.

After launch: Atlas pauses a free cluster after 30 days without connections, and
Netlify pauses the site if its monthly free credits run out.

## Known limits

- The code proves that a quote is real, not that it supports the match. The
  evaluation in step 7 will measure that.
- Small differences, such as other capitals or a word split across lines in text
  copied from a PDF, count as missing.
- Contact removal misses names, street addresses, short local phone numbers and
  personal sites written without `http` or `www`.
- Visitors with IPv6 can get a new daily limit by changing their address.
- When Groq is down, so is FitProof.
