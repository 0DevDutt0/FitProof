# FitProof plan

FitProof checks a pasted resume against a pasted job post. It lists the job's
must-haves as covered, partly covered or missing. Covered and partly covered
need an exact quote from the resume. No quote means missing.

## Current state

| Step | What | Status |
|---|---|---|
| 1 | Project setup, types, Zod schemas | Merged |
| 2 | Matching logic and quote check | Merged |
| 3 | Gemini and Groq calls, retry, fallback | Merged |
| 4 | API route, limits, MongoDB | Merged |
| 5 | The page and the sample button | Built, waiting for review |
| 6 | Playwright end-to-end test, GitHub Actions | Not started |
| 7 | Evaluation script | Not started |
| 8 | README | Not started |
| 9 | Deployment to Netlify Free | Only when the owner says the project is finished |

Work stops after each step for review.

## How it works

1. The browser sends the resume and job post to `POST /api/check`.
2. The input is validated and the visitor's daily check is counted.
3. Email addresses, links and most phone numbers are removed.
4. Gemini (`gemini-3.5-flash-lite`) lists the must-haves with quotes. An invalid
   answer gets one retry, then Groq (`openai/gpt-oss-120b`). A rate limit,
   timeout or outage goes straight to Groq.
5. Code checks every quote. A must-have that is not in the job post is dropped.
   One without a real resume quote is marked missing.
6. MongoDB stores counts, provider and timings. It never stores pasted text.

## Decisions

- **Must-haves use the job post's own words.** The model may not write its own
  skill names, because code could not check them.
- **Gemini's free tier is not used for visitors in the EEA, the UK or
  Switzerland,** or when the country is unknown. Google's terms don't allow it.
  Those visitors get Groq only.
- **The page tells visitors** that the text goes to Google or Groq and that
  Google's staff may read it. They confirm they are 18 or older and have removed
  private details.
- **One exception to "only results and timings":** the daily limit needs a
  scrambled IP address and a counter. They expire at midnight UTC.
- **If the database is down, checks stop,** because the limit can't be counted.

## Limits

| What | Limit |
|---|---|
| Resume | 12,000 characters |
| Job post | 8,000 characters |
| Checks per visitor | 10 a day |
| Model calls per check | 3 at most, 12 seconds each |
| Netlify function | 60 seconds |
| Groq free plan (seen on 2026-12-30) | 8,000 tokens a minute, 100 requests a day |

A full-length check uses about 5,300 Groq tokens, so Groq can take about one a
minute.

## Deployment checklist

Not to be started until the owner says the project is finished.

- [ ] **Add a Netlify edge function in front of `/api/check`.** It must set
      `x-visitor-ip` and `x-visitor-country` from Netlify's own data, and replace
      any values the visitor sends. Netlify documents this data for its own
      functions, not for Next.js routes. Without the edge function, all visitors
      share one daily limit and only Groq is used.
- [ ] After deploying, send fake `x-visitor-ip` and `x-visitor-country` headers
      and confirm they are ignored.
- [ ] **Never set `DEV_COUNTRY` on Netlify.** It is only for a developer's own
      computer. On Netlify it would treat visitors with an unknown country as if
      they were in that country, and could send their text to Gemini against
      Google's terms.
- [ ] Set `GEMINI_API_KEY`, `GROQ_API_KEY`, `MONGODB_URI` and `IP_HASH_SECRET`
      on Netlify. Use a new `IP_HASH_SECRET`, not the one from the laptop.
- [ ] **Open Atlas network access.** Atlas only accepts listed IP addresses. We
      found no documented fixed addresses for Netlify functions, so the list will
      probably need `0.0.0.0/0` (anywhere). The password is then the only
      protection: use a long random one, and a database user that can only read
      and write the `fitproof` database.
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
