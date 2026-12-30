# Security and privacy

How FitProof protects visitors and itself, what it stores, and what is still
undecided. Sources were read on 2026-12-30. This is not legal advice.

Two decisions are waiting for the owner:

1. [Which AI services may see real resumes](#ai-services-decision-needed)
2. [Whether Atlas may be opened to all addresses](#atlas-network-access-decision-needed)

One part is not built yet: the [trusted proxy](#the-trusted-proxy-not-built-yet).
**Until it exists and has been tested on the live site, FitProof cannot tell
visitors apart in production.**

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

FitProof needs the visitor's address (daily limit) and country (Google's rules).
Anyone can send headers that claim both, so the app believes `x-visitor-ip` and
`x-visitor-country` only together with `x-proxy-secret`, which must equal
`PROXY_SECRET`. Without it, everyone shares one limit of 10 checks a day and only
Groq is used. That is safe, but the live site would hardly be usable.

A Netlify edge function in front of `/api/check` must, for every request:

1. Remove `x-visitor-ip`, `x-visitor-country` and `x-proxy-secret`, whatever they
   contain.
2. Set `x-visitor-ip` from `context.ip` and `x-visitor-country` from
   `context.geo.country.code`. If a value is missing, leave its header out.
3. Set `x-proxy-secret` from the `PROXY_SECRET` setting.
4. Pass the request on without changing its body.
5. Never log these values or send the secret to the browser.

What Netlify documents:

- `context.ip` and `context.geo` hold the visitor's address and country
  ([edge functions](https://docs.netlify.com/build/edge-functions/api/)).
- Every function also has a default address, `/.netlify/functions/<name>`
  ([functions](https://docs.netlify.com/build/functions/configuration/)). A visitor
  might skip the edge function that way, so the app needs the secret and cannot
  just trust that the edge function ran.

What it does not document, so it must be tested on the live site:

- that changed request headers reach a Next.js route
- that `context.ip` and `context.geo` ignore headers a visitor sends

Tests before trusting it: send fake headers and confirm they change nothing, call
the default function address and confirm the same, and confirm that two networks get
separate limits.

## AI services: decision needed

**Problem:** FitProof uses Gemini with a free key. Google's terms for unpaid use say:
"Do not submit sensitive, confidential, or personal information to the Unpaid
Services." A resume is personal information, even without a name or an email
address. Telling visitors that Google's staff may read it does not change what
Google allows.

No provider code has been changed. The table shows what applies to our use.

| | Gemini, free key | Groq, free plan |
|---|---|---|
| Personal information | Not allowed | No general ban. We must have told visitors and have their consent |
| Used to improve products or models | Yes | No, unless we allow it |
| Who looks at it | "human reviewers may read, annotate, and process your API input and output" | Groq, only as needed to run the service, fix faults, check for abuse or obey the law |
| Kept | 55 days for abuse checks | Not by default. Up to 30 days for faults or suspected abuse, in the US |
| Can storage be switched off | Not documented for free keys | Yes, "Zero Data Retention". The data page says all customers, the agreement says "eligible" ones. Check in the console |
| EEA, UK, Switzerland | Only the paid service | No restriction found |
| Hiring | No automated decisions that harm people in employment without human supervision | The same rule |
| Age | Not for sites that under-18s are likely to use | Customers must be 18 |

Both also say "not for consumer use", which seems to describe the developer, not
the visitor. The wording is open to interpretation.

Google's API terms also require a privacy policy that says what is collected and
shared. FitProof has notes on the page but no separate policy yet.

**Options**

| | What changes | Cost |
|---|---|---|
| **A. Groq only** (recommended) | Remove Gemini, turn on Zero Data Retention, update the page | One provider. Groq's free limits then apply to the whole site: 100 requests and, on its public page, 200,000 tokens a day. That is about 37 full-length checks a day, one a minute |
| B. Gemini for the built-in sample only | As A, but the made-up sample still goes to Gemini | A little more code. The sample no longer uses Groq's limit |
| C. No change | Nothing | Goes against Google's terms for every real resume. Not recommended |
| D. Paid Gemini | Google may then process personal data and doesn't use it to improve products | Needs a billing account, which the project rules out |

With A the country is no longer needed, so the proxy only has to pass on the
address. B still needs it, because Google's rule for the EEA, the UK and Switzerland
also covers the sample. Until the proxy exists, a live site would use only Groq
anyway.

Whatever is chosen: FitProof is for people checking their own resume. It should not
be offered to employers for screening, because of the hiring rule above.

Sources: [Gemini API terms](https://ai.google.dev/gemini-api/terms) (effective
2026-03-23), [usage policies](https://ai.google.dev/gemini-api/docs/usage-policies),
[prohibited uses](https://policies.google.com/terms/generative-ai/use-policy),
[Google APIs terms](https://developers.google.com/terms),
[Groq: your data](https://console.groq.com/docs/your-data),
[Groq services agreement](https://console.groq.com/docs/legal/services-agreement)
(2026-06-22), [Groq acceptable use](https://console.groq.com/docs/legal/ai-policy),
[Groq limits](https://console.groq.com/docs/rate-limits).

## Atlas network access: decision needed

**Problem:** Atlas only accepts connections from listed addresses. On the free plans
there is no address to list:

- Netlify functions connect from addresses that "will fluctuate". Fixed ones are an
  add-on to Enterprise plans
  ([source](https://docs.netlify.com/manage/security/private-connectivity/)).
- Free Atlas clusters support neither private endpoints (M10 and up) nor VPC peering
  ([endpoints](https://www.mongodb.com/docs/atlas/security-private-endpoint/),
  [peering](https://www.mongodb.com/docs/atlas/security-vpc-peering/)).

So with Netlify Free and Atlas M0, the only documented way to connect is to allow
every address (`0.0.0.0/0`). This has **not** been switched on and needs the owner's
approval first.

**What it would mean**

- Anyone could try to log in. MongoDB warns that it "can expose your deployment to
  unauthorized access, data exfiltration, and other malicious activity".
- The database password would be the only barrier. TLS is always on.
- Misuse would be hard to notice. Free clusters have no login history and no log
  downloads.
- Someone who got in would find today's visitor codes and check counts, but no
  resumes, job posts or addresses.

**What would limit the damage, for free**

- A separate database user for the app with a long random password, used nowhere
  else, and nothing else in the cluster.
- A custom role instead of `readWrite`. The app needs only these rights, and each of
  them. Tested with a local MongoDB 8.3.16, not on Atlas:

  | Collection | Rights |
  |---|---|
  | `fitproof.visits` | find, insert, update, createIndex |
  | `fitproof.runs` | insert, createIndex |

  With this role, a stolen password cannot read saved runs, delete anything or reach
  another database. It could still change today's counters and add records.

**Alternatives**

- Keep the counters somewhere other than Atlas, such as storage that Netlify itself
  provides. This changes the architecture and has not been looked into.
- X.509 certificates instead of a password. Free clusters support them, but the
  network stays just as open.
- Fixed addresses from Netlify or a paid Atlas cluster. Both cost money.

## Known gaps

- Visitors with IPv6 usually control many addresses and could get a new limit with
  each one. The proxy or the app should group them, for example by their first 64
  bits.
- There is no limit for the whole site, so a few busy visitors can use up the free
  AI quota for everyone.
- Contact removal misses names, street addresses, short local phone numbers and
  personal sites written without `http` or `www`.
- Netlify's own logs may hold visitors' addresses. This has not been checked, and the
  page does not mention it.
