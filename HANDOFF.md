# Handoff

Updated 2026-12-30. Read this first, then `PLAN.md` (roadmap, decisions,
deployment checklist), `docs/security-and-privacy.md` (storage, API protection, Groq,
Atlas) and `design-system/fitproof/MASTER.md` (look of the page).

## Where things stand

- **Step 5 is finished and merged.** `main` and `step-5-page` are the same commit, here
  and on GitHub: the one that contains this version of the file. If
  `git log -1 origin/main` shows something else, find out why before doing anything.
- **Not deployed. Step 6 has not started.**
- **Groq is the only AI service.** Gemini is gone, and there is no fallback.

| Commit | What |
|---|---|
| `da9be78` | Step 4 |
| `9d34107` | Step 5, the page |
| `ef5706a` | Fixes from the step 5 review |
| `85290a7` | Groq as the only AI service |

## Next action (needs the owner)

1. **Look at the Atlas IP access list now.** The app logs in to the database as an Atlas
   administrator. If the list contains `0.0.0.0/0`, remove it.
2. **Give the app its own database user** with the six-right role. The steps are in
   `docs/security-and-privacy.md`. Then this must print OK:
   `node --env-file=.env.local scripts/check-database-user.mjs`
3. **Switch on Zero Data Retention** in the
   [Groq console](https://console.groq.com/settings/data-controls), and say whether the
   free plan offers it. The text on the page can be shortened once it is on.
4. Delete the old `GEMINI_API_KEY` in Google AI Studio, and its line and `DEV_COUNTRY`
   from `.env.local`. Nothing uses them any more.
5. Approve step 6 (Playwright end-to-end tests and GitHub Actions). Do not start it
   without that.

## Decisions by the owner on 2026-12-30

- Only Groq gets resumes and job posts. No fallback. If Groq is down or its free limit
  is used up, the page says that FitProof is temporarily unavailable.
- Atlas may accept every address (`0.0.0.0/0`), but only after the database safeguards
  are confirmed. **They are not, so it was not added.**

## Not finished, and what it means

| What | Effect |
|---|---|
| The database user is an `atlasAdmin`, and the six-right role does not exist on the cluster | Atlas must stay closed, so the site cannot go live |
| The trusted proxy (a Netlify edge function) is not built | Visitors cannot be told apart. **All of them share 10 checks a day** |
| Zero Data Retention is not confirmed | The page says that Groq may store text for up to 30 days |
| Whether `0.0.0.0/0` is already on the Atlas list, and whether alerts are on | Only visible on the Atlas website |
| No privacy policy, no limit for the whole site, IPv6 visitors can get around the daily limit | See the known gaps in `docs/security-and-privacy.md` |

## Checks run on 2026-12-30

Passed on Node 24.24.0, in a clean copy without `.env.local`:

- `npm ci` (0 known vulnerabilities), `npm test` (281 of 281 tests in 18 files),
  `npm run typecheck`, `npm run lint`, `npm run build`
- There were 309 tests before. The tests for Gemini, the country rules and
  `DEV_COUNTRY` went with that code

Passed with the real services, with made-up text only:

- Groq accepts the longest possible request (about 6,500 tokens) and the built-in sample.
  A third request within the minute was refused by Groq's real limit, and the app
  recognised it
- Atlas: TLS 1.3 with a valid certificate, and no connection without TLS. The user check
  failed, as described above

Passed on the production build in Chromium, with fake AI replies and a temporary MongoDB,
at 375, 768 and 1440 px: both "temporarily unavailable" messages, the page text, the
sample button, edits, axe-core 4.12.1 (no violations), no sideways scrolling. The browser
talked to nothing but the app. A review agent checked the screenshots.

The built files contain none of the values in `.env.local`, and nothing from Google's AI.

**Not tested:** real phones, Firefox, Safari, screen readers, Netlify, the app with the
six-right role on Atlas, and a whole check through the page with the real Groq and Atlas
since the change. The page itself has no automated test until step 6.

## Good to know

- The next check that is saved to Atlas creates the 30-day index. The two records there
  are from 2026-12-30, so MongoDB deletes them around 2027-01-29.
- The whole site can do about one full-length check a minute and 30 a day, because of
  Groq's free limits.
- A wrong or expired `GROQ_API_KEY` looks like an outage to visitors, and nothing is
  written to the log about it.
- The code proves a quote is real, not that it supports the match (step 7).

## Working rules from the owner

- One step at a time, then stop for review. Never push, merge or deploy without
  explicit approval, and never force-push. Netlify only when the owner says the project
  is finished.
- **Every development task ends with a review ZIP** in `review-packages/` (ignored by
  git), with a timestamp in its name. It holds the changed files, their tests and test
  settings, `HANDOFF.md`, `PLAN.md`, the security document, git evidence, the output of
  the checks, a README, a manifest and SHA-256 checksums. It never holds `.env` files,
  secrets, personal information, `node_modules` or build output. Test the ZIP and report
  its path, size, checksum and number of files.
- Only free services, nothing that needs a card.
- Never save, log or document pasted text, keys or connection strings.
- Use made-up data only. Never invent test results, and never say that a setting is on
  without having seen it.

## Local setup notes

- `.nvmrc` asks for Node 24. The laptop's own Node is 26, so the checks used a
  temporary copy of 24 from nodejs.org.
- `.env.local` needs `GROQ_API_KEY`, `MONGODB_URI` and `IP_HASH_SECRET`. Git ignores it.
  `PROXY_SECRET` is only for Netlify.
- To test without real services, use a copy without `.env.local`, and set
  `GROQ_BASE_URL` to a fake server, as `src/test/fake-models.ts` does.
- `FitProof/` inside the project is an unrelated empty Python environment, and
  `.playwright-mcp/` holds review screenshots. Both are excluded from git on this
  laptop only.
- TypeScript stays on 6.0 and ESLint on 9: Next.js's lint setup does not support
  newer versions yet.
- Tests need no keys or internet, except that `mongodb-memory-server` downloads
  MongoDB (about 880 MB) the first time it runs on a computer.
