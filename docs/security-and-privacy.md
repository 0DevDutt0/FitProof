# Security and privacy

How FitProof protects visitors and itself, and what it stores. Sources were read on
2026-12-30. Checks were last updated on 2027-01-01. This is not legal advice.

Not finished yet:

- **Atlas is not open to every address, and must not be opened yet.** The app now has its
  own small database user, but two things are still missing. See
  [Atlas network access](#atlas-network-access).
- **Groq's Zero Data Retention has not been confirmed.** See
  [AI service](#ai-service-only-groq).
- **The [trusted proxy](#the-trusted-proxy-not-built-yet) does not exist.** Until it is
  built and tested on the live site, FitProof cannot tell visitors apart in
  production, and all of them share one limit of 10 checks a day.

## What has been checked, and by whom

**Confirmed by the owner** on the Atlas and Google websites. These were not seen while
this document was written:

- the custom role `fitproofApp` with its six actions
- a database user only for FitProof
- one entry on the IP access list, a single address (`/32`), and no `0.0.0.0/0`
- the old Gemini API key removed

**Verified on 2027-01-01** from the owner's computer, with made-up text:

| Check | Result |
|---|---|
| `scripts/check-database-user.mjs` | The role is `fitproofApp`. No right is missing and there is none beyond the six |
| Reading `runs` with the app's user | Refused |
| One whole check through the page, real Groq and real Atlas | 2 of 3 must-haves covered, each with its quote. One call to Groq |
| The daily counter | No document before the check, 1 after it, expiring at midnight UTC |
| The saved run, seen in the database driver's log | Date and time, service, counts, call timings and total time. MongoDB accepted it |
| Pasted words in that log | None |
| The `runs` expiry index | Did not exist before this check. The check created it, at 30 days |
| Values from `.env.local` in the built browser files | None |
| What the browser talked to, stored and reported | Only the app. No local or session storage, no cookie, no console message |

The saved run was not read back, because the app's user may not read `runs`. Only the
Atlas website can show it.

**Not verified:** Groq's Zero Data Retention, Atlas alerts and activity monitoring, the
IP access list itself, whether TLS is still enforced as on 2026-12-30, and anything on
Netlify.

## Automated checks

`npm test` and `npm run test:e2e` run without keys and use no free quota. The browser
tests start the built app with a fake Groq and a temporary MongoDB, and fail if a change
lets pasted text be saved, logged or kept in the browser, lets contact details reach the
AI service, drops a security header, lets another website run a check, shows a quote that
is not in the resume, or sends anything from the page to another site.

## What is stored

| Where | What | Deleted |
|---|---|---|
| `runs` | Date and time, AI service that answered, counts of covered, partly covered and missing, total time, and for each AI call: service, time and outcome | 30 days after the check |
| `visits` | A visitor code, the number of checks today, the time it expires | At midnight UTC |

- The resume, the job post and the quotes are never stored or logged. Tests check
  this for a success and for several kinds of error.
- MongoDB deletes both with TTL indexes. That is a background job which runs about
  once a minute, so a record can outlive its limit by a minute or more. It is not
  instant, and MongoDB does not promise an exact time.
- A run is only saved after its TTL index is confirmed. If that fails, the visitor
  still gets the result and nothing is saved.
- To change the 30 days, change `RUN_RETENTION_DAYS` **and** run this once as an
  Atlas admin, because `createIndex` cannot change an existing limit and the app's
  database user is not allowed to:
  `db.runCommand({ collMod: "runs", index: { keyPattern: { createdAt: 1 }, expireAfterSeconds: <seconds> } })`
- The page lists all of this in its footer. A test compares that text with the
  fields that are really saved.

## The visitor code

The daily limit needs to recognise a visitor for one day. FitProof stores
`HMAC-SHA256(IP_HASH_SECRET, "<UTC date> <IP address>")`, never the address.

| | Example | Points to a person? |
|---|---|---|
| Personal information | A name, an email address, an IP address | Yes, alone or with other information |
| Pseudonymous | The visitor code | Only for someone who has the secret key |
| Anonymous | "12 checks today" | No |

The code is **pseudonymous, not anonymous**. Someone with the key could try every
address and find the one that gives the code. The GDPR still treats such data as
personal (Article 4(5) and Recital 26), and so should we. What limits the risk:
the date is part of the code, so without the key two days cannot be linked, and the
code is deleted soon after the day ends. Keep `IP_HASH_SECRET` out of the database
and change it if it leaks.

## What the API accepts

`POST /api/check` refuses a request at the first test it fails. Nothing is
counted, stored or sent to an AI service until the first four have passed.

| Test | Refused with |
|---|---|
| `Origin` is our own address, and `Sec-Fetch-Site`, if sent, is `same-origin` | 403 `wrong_origin` |
| `Content-Type` is `application/json` | 415 |
| At most 121,000 bytes, counted while reading, not taken from `Content-Length` | 413 |
| Valid JSON, both texts within their limits, the box ticked | 400 |
| Fewer than 10 checks today | 429 |

- A missing, hidden (`null`) or malformed `Origin` is refused. Browsers always send
  one with this request.
- Leaving CORS closed would not be enough. It hides the answer from the other
  website, but the check would still run and count.
- Our own address comes from `x-forwarded-host`, or `Host` without it. Next.js does
  the same for Server Actions. Netlify's Next.js adapter tests assume that Netlify
  sets it, but the Netlify docs don't say so. Check it on the live site.
- This stops other websites, not scripts. A script can send any header, and only
  the daily limit holds it back.

## Security headers

Set in `next.config.ts` for every page and API answer. The browser tests check them on the
built app.

| Header | Value | Why |
|---|---|---|
| `Content-Security-Policy` | Only our own site, no plugins, no frames | Limits what injected code could load or send. No other site can frame the page |
| `X-Content-Type-Options` | `nosniff` | Files are only used as the type we declare |
| `Referrer-Policy` | `same-origin` | Other sites don't learn that a visitor came from here |
| `Permissions-Policy` | No camera, location or microphone | The page needs none of them |
| `Strict-Transport-Security` | One year, production only | Browsers stay on HTTPS. Without `includeSubDomains`, so other subdomains are not affected |

**Known weakness:** scripts inside the page (`'unsafe-inline'`) stay allowed.
Next.js writes some into every page. Blocking them would mean building the page
anew for every visit, which is slower and costs Netlify credits each time. The
experimental SRI option is not a way out: tested on Next.js 16.5.3, the browser
blocked 8 scripts and the page stopped working. The risk is small, because pasted
text is only ever shown as text.

`'unsafe-eval'` is allowed in development only, where React needs it.

## The trusted proxy (not built yet)

The daily limit needs the visitor's address. Anyone can send a header that claims one,
so the app believes `x-visitor-ip` only together with `x-proxy-secret`, which must
equal `PROXY_SECRET`. Without it, everyone shares one limit of 10 checks a day. That
is safe, but the live site would hardly be usable.

A Netlify edge function in front of `/api/check` must, for every request:

1. Remove `x-visitor-ip` and `x-proxy-secret`, whatever they contain.
2. Set `x-visitor-ip` from `context.ip`. If it is missing, leave the header out.
3. Set `x-proxy-secret` from the `PROXY_SECRET` setting.
4. Pass the request on without changing its body.
5. Never log these values or send the secret to the browser.

What Netlify documents:

- `context.ip` holds the visitor's address
  ([edge functions](https://docs.netlify.com/build/edge-functions/api/)).
- Every function also has a default address, `/.netlify/functions/<name>`
  ([functions](https://docs.netlify.com/build/functions/configuration/)). A visitor
  might skip the edge function that way, so the app needs the secret and cannot
  just trust that the edge function ran.

What it does not document, so it must be tested on the live site:

- that changed request headers reach a Next.js route
- that `context.ip` ignores headers a visitor sends

Tests before trusting it: send fake headers and confirm they change nothing, call
the default function address and confirm the same, and confirm that two networks get
separate limits.

## AI service: only Groq

**Decided by the owner on 2026-12-30: only Groq gets resumes and job posts.** There is
no second service and no fallback. Gemini was removed, because Google's terms for free
keys say: "Do not submit sensitive, confidential, or personal information to the Unpaid
Services" ([source](https://ai.google.dev/gemini-api/terms)). A resume is personal
information, even without a name.

A test checks that pasted text goes to `api.groq.com` and nowhere else.

**What Groq says about our use**

| | |
|---|---|
| Kept | "By default, Groq does not retain customer data for inference requests." It may log inputs and outputs to fix faults or look into suspected abuse, "for up to 30 days, unless legally required to retain longer" |
| Where | In the United States |
| Training | Not allowed "unless explicitly granted permission or instructed by Customer" |
| Personal information | No general ban, but we must have told visitors and have their consent |
| Hiring | No automated decisions that harm people in employment without human supervision. FitProof is for people checking their own resume, and should not be offered to employers for screening |

Sources: [your data](https://console.groq.com/docs/your-data),
[services agreement](https://console.groq.com/docs/legal/services-agreement)
(2026-06-22), [acceptable use](https://console.groq.com/docs/legal/ai-policy).

**Zero Data Retention: not confirmed**

With this setting Groq keeps nothing, not even for faults or abuse. Its data page says
all customers may switch it on, while its agreement says "eligible" ones. Groq offers no
way to read the setting without logging in, so nobody has confirmed it for this account.
The page therefore tells visitors what Groq may do without it.

To switch it on, an organization admin opens
[Settings > Data Controls](https://console.groq.com/settings/data-controls) and enables
Zero Data Retention. Until someone has seen it on, do not say that it is.

**When Groq cannot answer**

| Groq | What the visitor sees |
|---|---|
| Free limit used up (429) | "FitProof is temporarily unavailable, because the free AI limit has been reached." |
| Down, too slow or unreachable | "FitProof is temporarily unavailable, because the AI service is not responding." |
| Answers, but unusable twice in a row | "The AI service did not give a usable answer.", or that it listed requirements that are not in the job post |

After a failure, Groq is not asked again for that check.

**Capacity.** Measured with the real service on 2026-12-30, with made-up text: a request
of the longest length is accepted and uses about 6,500 tokens, the built-in sample about
1,700. The account may use 8,000 tokens a minute and 100 requests a day. Groq's
[limits page](https://console.groq.com/docs/rate-limits) also lists 200,000 tokens a
day. For the whole site, that is one full-length check a minute and about 30 a day.

FitProof has notes about this on the page, but no separate privacy policy yet.

## Atlas network access

Atlas only accepts connections from listed addresses. Netlify's addresses "will
fluctuate", and fixed ones are an add-on to Enterprise plans
([source](https://docs.netlify.com/manage/security/private-connectivity/)). Free
clusters support neither private endpoints nor peering
([endpoints](https://www.mongodb.com/docs/atlas/security-private-endpoint/),
[peering](https://www.mongodb.com/docs/atlas/security-vpc-peering/)). So the free plans
only work together if every address (`0.0.0.0/0`) is allowed.

**Decided by the owner on 2026-12-30: allowed, but only after all of these are true.**

| Needed first | State on 2027-01-01 |
|---|---|
| A database user only for FitProof | Yes (confirmed by the owner) |
| The role with six rights | Yes (verified) |
| No administrator rights | Yes (verified) |
| A strong password: at least 16 characters of three or more kinds | **Not yet.** Set a new autogenerated password before the network is opened |
| TLS | Yes on 2026-12-30: TLS 1.3, and connections without TLS refused |
| No credentials in the browser code | Yes (verified) |
| Activity monitoring | **Not checked.** It needs the Atlas website |

**So `0.0.0.0/0` has not been added.** It is only needed when the site goes live.

**What is left for the owner** (on the Atlas website)

1. Database Users > the FitProof user > Edit > Edit Password > Autogenerate Secure
   Password. Put it into `MONGODB_URI` in `.env.local`, run
   `node --env-file=.env.local scripts/check-database-user.mjs`, and run one check.
2. Turn on alerts for connections and storage size, and look at the project's Activity
   Feed now and then. Free clusters have no login history and no log downloads, so this
   is all there is.
3. Only then add `0.0.0.0/0`, and only when the site goes live.

The role has these six actions, and the user has no other role:

| Database and collection | Actions |
|---|---|
| `fitproof`, `visits` | FIND, INSERT, UPDATE, CREATE_INDEX |
| `fitproof`, `runs` | INSERT, CREATE_INDEX |

With this role, a stolen password could still change today's counters and add records. It
could not read saved runs, delete anything or reach another database.

## Known gaps

- Visitors with IPv6 usually control many addresses and could get a new limit with
  each one. The proxy or the app should group them, for example by their first 64
  bits.
- With one AI service, FitProof stops when Groq does. That was accepted with the
  decision above.
- There is no limit for the whole site, so a few busy visitors can use up the free
  AI quota for everyone.
- Contact removal misses names, street addresses, short local phone numbers and
  personal sites written without `http` or `www`.
- Netlify's own logs may hold visitors' addresses. This has not been checked, and the
  page does not mention it.
