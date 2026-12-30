# Handoff

Updated 2026-12-30. Read this first, then `PLAN.md` (roadmap, decisions,
deployment checklist), `docs/security-and-privacy.md` (storage, API protection, the
open decisions and their sources) and `design-system/fitproof/MASTER.md` (look of
the page).

## Where things stand

- **Step 5 and the fixes from its review are committed locally on `step-5-page`.**
  Not pushed, merged or deployed. Step 6 has not started.
- `main` and `origin/main` are both at step 4, so the branch can fast-forward.

| Commit | What |
|---|---|
| `da9be78` | Step 4, tip of `main` and `origin/main` |
| `9d34107` | Step 5, the page |
| `ef5706a` | The fixes below |

The full hash of the fixes is `ef5706a226ead8cdbe588c7aa64e66e3439bfd6c`. This file was committed right after
them, so the branch is one commit further.

## Next action (needs the owner)

1. **Review the fixes.**
2. **Decide which AI services may see real resumes.** Google's terms for free keys
   say no personal information. Recommended: Groq only. Until then, do not change or
   remove Gemini.
3. **Decide whether Atlas may accept every address** when the site goes live. Do not
   add `0.0.0.0/0` without that approval.
4. Only after approval: push `step-5-page` and fast-forward `main`, never force-push.
5. Then make the change from decision 2, and start step 6 (Playwright end-to-end tests
   and GitHub Actions).

The facts, options and sources for 2 and 3 are in `docs/security-and-privacy.md`.

## Fixed

| # | Problem | Now | Where |
|---|---|---|---|
| 1 | "Try a sample" could replace a visitor's own job post without asking | Each box is checked by itself, and the page asks first | `sample.ts`, `check-form.tsx` |
| 2 | Old results stayed beside edited text | One reducer holds the texts and the outcome. An edit removes the result and ends a running check. Late answers are ignored | `check-state.ts` |
| 3 | Other websites could use `/api/check` | Only our own address, and only JSON | `request-guard.ts`, `route.ts` |
| 4 | Made-up must-haves looked like a job post without any | If all are made up: another try, then Groq, then an error. If some are: a note with the number | `match.ts`, `run-check.ts`, `ask-model.ts`, `results.tsx` |
| 5 | The footer left out saved data | Lists all of it. A test compares it with the database | `storage-note.tsx` |
| 6 | No security headers | Five headers, and no `X-Powered-By` | `next.config.ts` |
| 7 | Run records were kept forever | Deleted after 30 days | `store.ts` |
| 8 | Visitors could fake their address and country | Those headers need a secret from our own proxy. Production builds ignore `DEV_COUNTRY` | `visitor.ts` |
| 9 | Requests could be any size | 121,000 bytes, counted while reading | `request-guard.ts` |
| 10 | The visitor code was not explained | Called pseudonymous, not anonymous, on the page and in the docs | `storage-note.tsx` |

Files without a folder are in `src/lib`, `src/components` or `src/app/api/check`. The
rules for matching and for checking quotes did not change.

## Still open

- **The trusted proxy does not exist yet.** Until it is built and tested on Netlify, a
  live site cannot tell visitors apart: everyone would share 10 checks a day, and only
  Groq would be used. Do not call visitor identification secure before that.
- The two decisions above.
- Scripts inside the page stay allowed in the security policy. The reason and the
  failed experiment are in `docs/security-and-privacy.md`.
- No privacy policy, no limit for the whole site, and IPv6 visitors can get around the
  daily limit.

## Checks run on 2026-12-30, after the last code change

Passed on Node 24.24.0, in a clean copy without `.env.local`:

- `npm ci`: 0 known vulnerabilities
- `npm test`: 309 of 309 tests in 17 files (187 before the fixes)
- `npm run typecheck`, `npm run lint`, `npm run build`: exit 0, no warnings
- 16 guards broken on purpose, one at a time: a test failed each time

Passed on the production build, with fake AI replies and a temporary MongoDB:

- Chromium: sample button, edits, late answers, every message. No console errors, and
  the security policy reported nothing. `npm run dev` works too, with live reload
- Another website in Chromium: 3 of its 4 requests reached the server. None was
  counted, sent to an AI service or saved, and it could not show our page in a frame
- Over HTTP: 12 wrong requests refused, and a 300 MB upload cut off after about 2 MB
- axe-core 4.12.1: no violations, no sideways scrolling, at 375, 768 and 1440 px
- Screenshots at those widths, checked by a review agent

Passed as experiments: MongoDB really deleted a 31-day-old record and kept a 29-day-old
one. The app runs with the small database role in `docs/security-and-privacy.md`.

Passed earlier that day, before the fixes, and not repeated: a full-length live check
through Gemini and Atlas on step 4, and a live sample check on step 5.

**Not tested:** real phones, Firefox, Safari, screen readers, Netlify, the real AI
services, and Atlas with the new index or role. The page logic has unit tests, but the
page itself has no automated test until step 6.

## Good to know

- The next check that is saved to Atlas creates the 30-day index. The records already
  there are all from 2026-12-30, so MongoDB deletes them around 2027-01-29.
- `npm run build` and `npm start` follow the production rules, so on the laptop they
  use only Groq. Use `npm run dev` to test Gemini.
- 10 full visitors a day can use up Groq's 100 free requests. Its public limits page
  also lists 200,000 tokens a day, about 37 full-length checks.
- The code proves a quote is real, not that it supports the match (step 7).

## Working rules from the owner

- One step at a time, then stop for review. Never push, merge or deploy without
  explicit approval. Netlify only when the owner says the project is finished.
- Only free services, nothing that needs a card.
- Never save, log or document pasted text, keys or connection strings.
- Use made-up data only. Never invent test results.

## Local setup notes

- `.nvmrc` asks for Node 24. The laptop's own Node is 26, so the checks used a
  temporary copy of 24 from nodejs.org.
- `.env.local` holds five of the six settings listed in `.env.example`. Git ignores
  it. `PROXY_SECRET` is only for Netlify.
- To test without real services, use a copy without `.env.local`, and set
  `GOOGLE_GEMINI_BASE_URL` and `GROQ_BASE_URL` to a fake server, as
  `src/test/fake-models.ts` does.
- `FitProof/` inside the project is an unrelated empty Python environment, and
  `.playwright-mcp/` holds review screenshots. Both are excluded from git on this
  laptop only.
- TypeScript stays on 6.0 and ESLint on 9: Next.js's lint setup does not support
  newer versions yet.
- Tests need no keys or internet, except that `mongodb-memory-server` downloads
  MongoDB (about 880 MB) the first time it runs on a computer.
