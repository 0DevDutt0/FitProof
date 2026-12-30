# Security and privacy

How FitProof protects visitors and itself, and what it stores. Sources were read on
2026-12-30. This is not legal advice.

Not finished yet:

- **The database user is an Atlas administrator.** Atlas must stay closed to unknown
  addresses until that is fixed. See [Atlas network access](#atlas-network-access).
- **Groq's Zero Data Retention has not been confirmed.** See
  [AI service](#ai-service-only-groq).
- **The [trusted proxy](#the-trusted-proxy-not-built-yet) does not exist.** Until it is
  built and tested on the live site, FitProof cannot tell visitors apart in
  production, and all of them share one limit of 10 checks a day.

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

Set in `next.config.ts` for every page and API answer.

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
Checked against the real cluster that day:

| Needed first | Result |
|---|---|
| A database user only for FitProof | **No.** The app logs in as an `atlasAdmin` |
| The role with six rights | **No.** It does not exist on the cluster |
| No administrator rights | **No** |
| A strong password | At least 16 characters of three or more kinds. Whether it is used elsewhere is unknown |
| TLS | Yes. TLS 1.3 with a valid certificate. Connections without TLS are refused |
| No credentials in the browser code | Yes. The built files were searched for the real values |
| Activity monitoring | Not checked. It needs the Atlas website |

**So `0.0.0.0/0` was not added.** An open network with an administrator password would
let anyone who gets that password read, change or delete everything. Whether the list
already contains `0.0.0.0/0` can only be seen on the Atlas website (Database & Network
Access > IP Access List). If it is there, remove it until the steps below are done.

**What the owner has to do** (these steps need the Atlas website)

1. Database & Network Access > Custom Roles > Add New Custom Role. Name it
   `fitproofApp` and give it exactly:

   | Database and collection | Actions |
   |---|---|
   | `fitproof`, `visits` | FIND, INSERT, UPDATE, CREATE_INDEX |
   | `fitproof`, `runs` | INSERT, CREATE_INDEX |

2. Database Users > Add New Database User > Password > Autogenerate Secure Password.
   Choose only `fitproofApp` under Custom Roles, and restrict the user to this cluster.
3. Put the new user and password into `MONGODB_URI` in `.env.local`.
4. Run `node --env-file=.env.local scripts/check-database-user.mjs`. It must end with
   "OK: exactly the six rights FitProof needs."
5. Run one check with `npm run dev`, to see that the app works with this user.
6. Turn on alerts for connections and storage size, and look at the project's Activity
   Feed now and then. Free clusters have no login history and no log downloads, so this
   is all there is.
7. Only then add `0.0.0.0/0`, and only when the site goes live.

With this role, a stolen password could still change today's counters and add records. It
could not read saved runs, delete anything or reach another database. The app and the
script were tested with the role on a local MongoDB 8.3.16, not on Atlas, which runs
8.0.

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
