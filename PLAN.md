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
| 5 | The page and the sample button | Built, reviewed and fixed on `step-5-page`. Not merged. See `HANDOFF.md` |
| 6 | Playwright end-to-end test, GitHub Actions | Not started |
| 7 | Evaluation script | Not started |
| 8 | README | Not started |
| 9 | Deployment to Netlify Free | Only when the owner says the project is finished |

Work stops after each step for review. What is stored, how the API is protected and
the two open decisions are in `docs/security-and-privacy.md`.

## How it works

1. The browser sends the resume and job post to `POST /api/check`.
2. Requests from other websites and requests that are too big or invalid are
   refused. Then the visitor's daily check is counted.
3. Email addresses, links and most phone numbers are removed.
4. Gemini (`gemini-3.5-flash-lite`) lists the must-haves with quotes. An invalid
   answer gets one retry, then Groq (`openai/gpt-oss-120b`). A rate limit,
   timeout or outage goes straight to Groq.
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
- **Gemini's free tier is not used for visitors in the EEA, the UK or
  Switzerland,** or when the country is unknown. Google's terms don't allow it.
  Those visitors get Groq only.
- **The page tells visitors** that the text goes to Google or Groq and that
  Google's staff may read it. They confirm they are 18 or older and have removed
  private details.
- **One exception to "only results and timings":** the daily limit needs a counter
  and a code made from the IP address and the date. The code is pseudonymous, not
  anonymous. Both expire at midnight UTC.
- **Run records are deleted after 30 days** by MongoDB, in the background.
- **Visitor headers count only with a secret** that our own proxy adds. Anyone can
  send headers, so without it nobody is told apart and only Groq is used.
- **Open: may real resumes go to Gemini's free tier?** Google's terms say no personal
  information. Groq only is recommended. Waiting for the owner.
- **Open: may Atlas accept every address?** On the free plans there is no other
  documented way to connect. Waiting for the owner.
- **If the database is down, checks stop,** because the limit can't be counted.

## Limits

| What | Limit |
|---|---|
| Resume | 12,000 characters |
| Job post | 8,000 characters |
| Request | 121,000 bytes |
| Checks per visitor | 10 a day |
| Run records | 30 days |
| Model calls per check | 3 at most, 12 seconds each |
| Netlify function | 60 seconds |
| Groq free plan (seen on 2026-12-30) | 8,000 tokens a minute, 100 requests a day |

A full-length check uses about 5,300 Groq tokens, so Groq can take about one a
minute.

## Deployment checklist

Not to be started until the owner says the project is finished.

- [ ] **Decide which AI services may see real resumes,** and make the change.
- [ ] **Decide on Atlas network access.** Do not add `0.0.0.0/0` without the owner's
      approval. If it is approved, first create a database user for the app only,
      with the small custom role in `docs/security-and-privacy.md` and a long random
      password.
- [ ] **Add the trusted proxy,** a Netlify edge function in front of `/api/check`.
      `docs/security-and-privacy.md` lists what it must do. Without it, all visitors
      share one daily limit and only Groq is used.
- [ ] Set `GEMINI_API_KEY` (unless Gemini is dropped), `GROQ_API_KEY`,
      `MONGODB_URI`, `IP_HASH_SECRET` and `PROXY_SECRET` on Netlify. Use new secrets,
      not the ones from the laptop. `DEV_COUNTRY` is ignored there.
- [ ] Turn on Zero Data Retention in the Groq console, and confirm that the free
      plan offers it.
- [ ] Add a privacy policy. Google's API terms ask for one.
- [ ] **On the live site, confirm** what Netlify does not document:
  - a normal check works. If it fails with `wrong_origin`, the address in
    `x-forwarded-host` is not the public one
  - fake `x-visitor-ip`, `x-visitor-country` and `x-proxy-secret` headers change
    nothing, also when calling `/.netlify/functions/...` directly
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
