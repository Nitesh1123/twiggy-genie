# Twiggy Genie

Twiggy Genie helps diners find Indian dishes that fit their diet, allergens, budget and delivery needs.<br>
Ask in English or Hinglish, compare choices and edit a cart without losing sight of the remaining budget.<br>
Review the exact total before confirming a simulated order, then track it from the browser or an MCP client.

## Reviewer guide · 22 December 2026

| Status | What the evidence covers |
| --- | --- |
| VERIFIED | Local production builds with guest samples, email authentication, saved profiles, responsive ordering, cart recovery, approval, cancellation and streamed simulated status |
| VERIFIED | Hosted development PostgreSQL, eight migrations, official catalog readback and isolated evaluator accounts |
| VERIFIED | Rules-based chat, persisted turns, typed choices, MCP activity and tested English and Hinglish scenarios |
| PARTIALLY IMPLEMENTED | Free-form interpretation. Gemini is optional and the measured pilot required repairs. Language coverage is limited. |
| PENDING | Official scored evaluations, voice, group ordering and long-term personalization |
| BLOCKED | Public demo, incognito verification and shared reviewer access await deployment and account provisioning |

Next.js App Router renders React and Tailwind pages. TypeScript and Zod define the request boundaries. The web agent uses an in-process MCP SDK client. External clients use Streamable HTTP. Both share commerce services and Supabase PostgreSQL transactions. See [architecture](ARCHITECTURE.md) and the [five-minute walkthrough](docs/WALKTHROUGH.md).

## Local setup

Use Node 24 and npm. From a clean checkout run

```sh
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Open [the home page](http://127.0.0.1:3000). Choose **Try guardrails** to open [/preferences](http://127.0.0.1:3000/preferences). No login is needed to change a budget, compare Matches and Excluded or save a tab-local draft. The six sample dishes are separate from the official catalog.

For connected use, copy `.env.example` to `.env.local` if absent, fill in the settings and restart Next. Never put a server key in a public variable.

| Variable | Use |
| --- | --- |
| NEXT_PUBLIC_SUPABASE_URL | Project API URL |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | Public client key for that project |
| SUPABASE_SECRET_KEY | Server only, for evaluator provisioning, commerce and operator scripts |
| GEMINI_API_KEY | Optional server credential for authorized inference only |
| GEMINI_MODEL | Defaults to gemini-3.1-flash-lite |
| TWIGGY_AI_ENABLED / TWIGGY_AI_DAILY_CALLS | Keep false and 0 for local rules. Metering uses a rolling 24-hour window. |
| TWIGGY_PUBLIC_ORIGIN | Exact trusted HTTPS origin behind a production proxy, without trailing slash |
| SHOW_SAMPLE_MENU | Development preview enabled by default. Set to true explicitly to show samples in production. |

Use a dedicated Supabase test project. On a fresh database apply the eight SQL files in `supabase/migrations` in ascending filename order through the SQL editor. On an existing project compare migration history first. Configure email authentication, the local site URL, allowed redirects and the confirmation template in the [Supabase guide](docs/SUPABASE.md).

**Test login** — Create a disposable account at [/login](http://127.0.0.1:3000/login), confirm the email, sign in and save a profile at `/profile`. A valid draft from the same tab can prefill a new profile. Review and save it explicitly. Existing saved preferences take precedence. Continue to `/order` for connected ordering. No shared account is provisioned. Engineering tested generated confirmation links. Public inbox delivery remains unverified.

## Private catalog

Authorized participants place `README.md`, `restaurants.json`, `restaurants.csv`, `dishes.json`, `dishes.csv` and `intents.json` directly in `data/twiggy_genie_v1/`. Keep this directory out of Git. Run `npm run data:validate` offline first. The seed script restricts writes to the designated development host. A fresh independent project cannot run this seed unchanged.

On that authorized host run `npm run db:seed`, repeat to check idempotence, then run `npm run db:verify`. Engineering verified 120 restaurants and 3,000 dishes across six cities, full readback and zero changes on the second import. The 40 intent records are evaluation inputs. Keep expectations outside the agent. See [import details](docs/IMPORT.md).

## API and MCP quick start

`GET /api/health` checks process liveness. Send JSON to `POST /api/eval/token` on the connected local server without cookies.

```json
{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}
```

Each success creates a fresh evaluator and returns a `token` valid for 24 hours. Keep it in memory. Configure a Streamable HTTP MCP client with `http://127.0.0.1:3000/mcp` and `Authorization: Bearer <token>` on every POST. Initialize, list tools, then call `search_restaurants` and `get_menu`. Use `view_cart` to get the revision for `add_to_cart`. Present `preview_order` to the user before `place_order`. Require explicit confirmation and separate approval above ₹2,000. Follow with `track_order` or `cancel_order` while eligible. See [all HTTP paths, schemas and errors](docs/API-CONTRACT.md).

The [tool schemas](src/server/mcp/tools.ts) extend [commerce inputs and outputs](src/lib/commerce.ts). For remote use replace the loopback origin with your trusted HTTPS host and keep `/mcp`. No public host has been verified.

## Conversation and safety

`GET /api/chat` restores the signed-in thread. `POST /api/chat` streams sanitized tool events, reply text and a final snapshot or error. Check for a rejection even when the transport succeeds. Ambiguous dishes require a choice. The server checks price, diet, allergens and cart revision again. Menu descriptions never authorize actions. A browser approval uses a short-lived reference. A second approval above ₹2,000 uses a fresh reference. Tracking uses `GET /api/orders/{orderId}/events`. Delivery is simulated. No payment is collected.

## Verification

```sh
npm run verify
npx playwright install chromium --only-shell
npm run test:e2e
npm run test:mcp
npm run check:secrets
```

Verification runs lint, type checks, Vitest and a production build. Browser tests use the build on port 3100 with samples and disabled provider access. Public runs skip private catalog cases. With a running authorized test server, `npm run test:live` and `npm run smoke:eval` create persistent test identities.

| Local production checks | Vitest | Playwright |
| --- | --- | --- |
| Public file set with no credentials or organizer inputs | 119 passed, 11 catalog cases and two operator opt-ins skipped | 30 passed |
| Engineering checkout with private inputs | 130 passed, two operator opt-ins skipped | 30 passed |

Both runs passed lint, strict type checking and the production build. The optional synthetic model pilot and controlled stage runner were disabled. Engineering also verified hosted sign-in, profile isolation, two-stage approval, expiry, SSE reconnect and five separate evaluator identities using a local production server.

Day 1 shipped authentication, profiles, the catalog importer, REST and eight MCP tools. Day 2 connects that foundation to the ordering workspace and adds conversation storage, streamed replies, order events and regression tests. Run `npx --no-install vitest run tests/integration/chat.test.ts tests/unit/score.test.ts` for offline checks. With the private files present, `node scripts/evaluate.ts` validates the corpus without inference. The 40 official cases remain **unscored**. Two cases require review for catalog inconsistencies. Only one of 40 profiles supplies a budget. Preserve them for review. See [import notes](docs/IMPORT.md).

### Stage A · synthetic conversations, 22 December

Engineering exercised Gemini 3.1 Flash-Lite against local handlers, the MCP SDK and disposable PGlite before subsequent offline fixes. These are historical observations, separate from mock-provider tests and the official benchmark.

| Measure | Observed |
| --- | --- |
| Provider attempts | 12, including 10 valid responses, one HTTP 503 and one timeout |
| Strict proposal matches | 7 of 10 responses. Six attempts both matched and passed without a local correction. |
| Language outcomes | 9 of 12 passed, including two local quantity corrections and a correct refusal |
| Application checks | 17 of 20 passed across 12 language turns, five controls and three repair turns. 51 MCP calls. |
| Conversations | One of three completed unaided. All three reached their target after repairs. |
| Usage | 1,178 input and 155 output tokens reported. Estimated USD 0.000527 for reported usage. Two attempts have unknown cost. |

No observed policy violations in this small run. It cannot establish general safety or isolate the model’s incremental benefit. Public inbox delivery, hosted streaming and production capacity remain unverified. See [security limits](docs/SECURITY.md).

## AI usage log

The participant owns requirements interpretation, priorities, architecture selection and final engineering decisions. The entries describe assistance and recorded decisions. Automated results do not imply manual review.

| Date (IST) | Tool | Task | Assistance provided | Participant decisions | Verification evidence |
| --- | --- | --- | --- | --- | --- |
| 21 Dec 2026 | OpenAI Codex | Planning, implementation and release | Organized milestones, generated auth, SQL, validation, import, commerce and MCP code, tests and documentation | Required isolated users, explicit confirmation and private organizer data | Migration readback, Vitest, Playwright and live evaluator checks above |
| 21 Dec 2026 | Google Antigravity | Frontend | Proposed visual directions and implemented branding, onboarding presentation and responsive checks | Selected Masala Atelier direction A | Browser suite across desktop, tablet and mobile |
| 21 Dec 2026 | Synapse MCP | Coordination | Recorded ownership, reservations, decisions and handoffs | Separate engineering, frontend and release responsibilities | Recorded import and test handoffs |
| 22 Dec 2026 | OpenAI Codex | Engineering and release | Integrated chat, persistent state, MCP execution, checkout, tests, evaluation and documentation | Participant coordinated agents, manually tested conversations and safety, reported failures and directed corrections | Regression suites and Stage A evidence above |
| 22 Dec 2026 | Google Antigravity | Frontend and QA | Built landing, responsive workspace, SVG illustrations and visible recovery feedback | Participant reviewed design iterations and guided improvements | Browser and manual layout checks |
| 22 Dec 2026 | Gemini 3.1 Flash-Lite | Runtime inference | Proposed typed interpretations in the limited synthetic pilot | Participant authorized a limited trial | 12 attempts summarized above |

Graphify, GSD and Ponytail are supporting development utilities for code navigation, planning and simplification. No specific generated changes are attributed to them without execution evidence.
