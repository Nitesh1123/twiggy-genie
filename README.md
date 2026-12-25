# Twiggy Genie

Order Indian food by describing what you can eat, how much you want to spend and when you need it. Compare dishes, ask whether another portion fits the budget, then review the exact total before confirming a simulated order.

[Five-minute walkthrough](docs/WALKTHROUGH.md) · [Architecture](ARCHITECTURE.md) · [HTTP and MCP](docs/API-CONTRACT.md) · [Evaluation results](#evaluation-results) · [AI usage log](#ai-usage-log)

## Reviewer guide · hosted Day 4 · 254ac9d

[Open Twiggy Genie](https://twiggy-genie-bice-five.vercel.app) · [Remote MCP](https://twiggy-genie-bice-five.vercel.app/mcp) · [Verified release 254ac9d](https://github.com/Nitesh1123/twiggy-genie/commit/254ac9d29de14369fba2f988f3c8570ec273edc6)

The hosted app uses deterministic rules with Gemini inference disabled. It simulates orders without payments, restaurant contact or dispatch. The local guest preview works without credentials.

**Access.** The project owner manually verified external signup via SMTP confirmation and subsequent login. That check covers one path. Delivery to other inboxes, resend and link expiry remain unverified. Reviewer access arrangements are pending. Keep credentials private. MCP evaluators obtain a separate bearer token without an email account.

| Surface | Verified scope |
| --- | --- |
| Web | Guest preview, saved profiles, separate item and order limits, cart recovery, explicit checkout approval and simulated order tracking. |
| Conversation | English and Hinglish examples, cart questions, discovery refinements and visible tool activity. The hosted checks used local rules. Free-form interpretation still misses some constraints, references and compound requests. |
| Voice | Browser dictation into an editable draft and optional spoken replies. Automated checks used mocked speech interfaces. Physical microphone, speaker and cross-browser quality remain unverified. |
| Database and MCP | Nine migrations on the evaluation database. A remote SDK client exercised all eight tools, including preview, confirmed placement, tracking and cancellation. |
| Returning customers | Review delivered dishes at current prices, pause history and see suggestions by meal period in India. Review leaves the cart unchanged. Shared ordering is unavailable. |

## Day 5 candidate · 25 December 2026

The local candidate pairs each ranked restaurant with a visible eligible dish. A dish position refers to the displayed list. A cart position refers to the current cart. The server checks the description and revision before changing a line. A request to spend a certain amount does not grant permission to raise a budget or choose a quantity. Supported compound requests can combine tracking or a cart edit with a balance question.

**After M6.** In supported dish searches, a group size gives context. With eligible results the assistant asks which dish and how many portions before editing the cart. This change has only offline evidence. The local interface also explains expired confirmation links, provides larger mobile city and budget buttons and links missing pages back home.

**Same-kitchen ordering.** With a dish in the cart, ask for other dishes from that restaurant. The app checks its menu, filters by current restrictions and remaining budget, and excludes dishes already in the cart. Select from the latest list. To remove a line, use the position shown in the cart. Switching kitchens still requires a separate decision to clear the cart.

**Local verification.** An earlier synthetic conversation never reached a two-line cart. After the fix, an offline check added a second eligible dish at the same kitchen and removed only the first. No order was placed. These local checks used no model calls. Hosted acceptance below applies to Day 4.

## Local setup

Use Node.js 24 and npm. Start from a clean checkout.

```sh
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Open [the home page](http://127.0.0.1:3000). Choose **Try guardrails** to open [/preferences](http://127.0.0.1:3000/preferences). No login is needed to change a budget, compare Matches and Excluded or save a tab-local draft. The six sample dishes are separate from the official catalog.

For connected testing, follow the [database runbook](docs/SUPABASE.md) first. A fresh project needs **nine migrations**. An existing database may have identical SQL registered under different timestamps. Reconcile its ledger before applying anything. Copy [.env.example](.env.example) to `.env.local` only if absent, configure a dedicated test project and restart Next.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser-safe URL and matching publishable key |
| `SUPABASE_SECRET_KEY` | Server-only Auth, evaluator and commerce operations |
| `TWIGGY_PUBLIC_ORIGIN` | Exact trusted HTTPS origin behind a production proxy, without trailing slash |
| `SHOW_SAMPLE_MENU` | Development examples are available by default. Keep false on hosted environments. |
| `TWIGGY_AI_ENABLED` and `TWIGGY_AI_DAILY_CALLS` | Keep false and 0 for rules-only operation. The independent database switch defaults to off. |
| `GEMINI_API_KEY`, `GEMINI_API_KEY_2`, `GEMINI_KEY_SLOT` and `GEMINI_MODEL` | Optional server-only inference settings. Leave absent for the initial rollout. |

Sign in with an authorized disposable test account at [/login](http://127.0.0.1:3000/login). A first-time user must review and save a profile at `/profile` before continuing to `/order`. A valid same-tab guest draft can prefill setup. Existing saved preferences take precedence.

## Private catalog

Authorized participants place the six organizer files under `data/twiggy_genie_v1/` and run `npm run data:validate` offline. Never publish the input files or expected answers. The development seeder and [evaluation importer](scripts/eval-catalog.ts) target separate, explicitly verified projects. Neither silently accepts an arbitrary project. See [import instructions](docs/IMPORT.md) for the offline check, read-only preflight and separately authorized transactional write.

The evaluation readback matched 120 restaurants, 3,000 dishes and 31,440 mapped values. A second import pass made no writes. A partial catalog or changed mapped value requires investigation. Never assume a timed-out write rolled back.

## API and MCP quick start

[Liveness](https://twiggy-genie-bice-five.vercel.app/api/health) checks the process. [Readiness](https://twiggy-genie-bice-five.vercel.app/api/ready) checks the database and two required RPC responses. For a connected local test, send JSON to `POST /api/eval/token` without cookies. Every successful request creates a persistent evaluator identity.

```json
{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}
```

Each success creates a fresh evaluator and returns a `token` valid for 24 hours. Keep it in memory. Configure a Streamable HTTP MCP client with `http://127.0.0.1:3000/mcp` and `Authorization: Bearer <token>` on every POST. Initialize, list tools, then call `search_restaurants` and `get_menu`. Use `view_cart` to get the revision for `add_to_cart`. Present `preview_order` to the user before `place_order`. Require explicit confirmation and separate approval above ₹2,000. Follow with `track_order` or `cancel_order` while eligible. See [all HTTP paths, schemas and errors](docs/API-CONTRACT.md).

The [tool schemas](src/server/mcp/tools.ts) extend [commerce inputs and outputs](src/lib/commerce.ts). For remote use replace the loopback origin with your trusted HTTPS host and keep `/mcp`. The [hosted MCP endpoint](https://twiggy-genie-bice-five.vercel.app/mcp) uses Streamable HTTP POST. A browser GET cannot initialize an MCP session.

## Conversation and safety

`GET /api/chat` restores the signed-in thread. `POST /api/chat` streams sanitized tool events, reply text and a final snapshot or error. Check for a rejection even when the transport succeeds. Ambiguous dishes require a choice. The server checks price, diet, allergens and cart revision again. Menu descriptions never authorize actions. A browser approval uses a short-lived reference. A second approval above ₹2,000 uses a fresh reference. Tracking uses `GET /api/orders/{orderId}/events`. Delivery is simulated. No payment is collected.

### English, Hinglish and speech

Try “Show vegetarian options under ₹400”, then “Add the second one” or “Do aur daal do” with a clear cart reference. “Make it three” sets a final quantity. “Three more” requests an increase. Ambiguity, expired choices and changed carts can require clarification or a fresh selection.

Use localhost or HTTPS in a browser that offers speech recognition and microphone permission. Choose Indian English or Hindi, start the microphone explicitly, review the transcript and press Send. A denied permission leaves typing available. Re-enable access in browser site settings before trying again. A transcript is limited to 600 characters. Review the final words on long requests. Voice input does not supply checkout approval.

Spoken replies require browser speech synthesis and an available voice. Listen, stop, replay or mute a completed reply. Recognition and synthesis support vary independently. The application sends reviewed text to chat. Browser speech services may process audio remotely.

### Authority and reliability

The planner may use Gemini to propose a structured interpretation. The server resolves current menu and cart references, validates safety and prices in integer paise, and enforces confirmation in PostgreSQL. Cart questions and plain previews can run locally. A transient provider failure permits only a narrowly defined read-only discovery fallback. There is no automatic retry or rotation to another key.

Blank key selection prefers the first configured slot. An explicit invalid selection fails locally. Both slots share a rolling 24-hour database meter. A permitted run needs a positive application cap up to 500, a separate enabled operator switch and room within the 50-call owner cap. A reservation precedes dispatch, so even a timeout can use capacity. Provider usage estimates and actual billing must be monitored separately.

[Shared request limits](docs/API-CONTRACT.md#request-limits) cover evaluator creation, reads, writes, chat, MCP and stream leases. Each evaluator has its own principal, cart and token digest. Expiry, revocation and operator-only data retirement are separate procedures. See [security boundaries](docs/SECURITY.md).

## Verification

```sh
npm run verify
npx playwright install chromium --only-shell
npm run test:e2e
npm run check:secrets
```

Verification runs ESLint with zero warnings allowed, strict TypeScript, Vitest and a production build. Playwright starts that build on port 3100 with samples enabled and database credentials empty. Keep inference off. On resource-constrained machines set `VITEST_MAX_WORKERS=2` for the test run.

| Verification by revision | Vitest | Playwright |
| --- | --- | --- |
| Day 5 isolated local build | 246 passed, 22 catalog skips and three opt-in skips | 85 passed, two viewport skips |
| [Day 4 public CI, 254ac9d](https://github.com/Nitesh1123/twiggy-genie/actions/runs/51582416353) | 200 passed, 22 private catalog skips and three opt-in skips | 78 passed |
| Day 3 public build, 7b1f535 | 144 passed, 12 catalog skips and two opt-in skips | 72 passed |
| Day 3 engineering checkout with authorized organizer inputs | 156 passed, two opt-in skips | 72 passed |

**Day 5 local checks.** Lint, strict type checking and one production build passed. Browser tests exercised desktop, tablet and mobile. Only mobile ran the 44-pixel target check. Remote CI and deployment are pending.

The opt-in suites cover a synthetic model pilot, a controlled stage and an isolated evaluation rehearsal. Keep the default verification offline. `npm run test:live` and `npm run smoke:eval` create persistent identities and require an authorized test target.

**Separate local-server checks against the evaluation database.** A local Next server connected to Mumbai. The SDK made 58 tool calls including expected denials across eight isolated evaluator principals. The suite checked all six cities and four diets, rejected four invalid profiles and verified extra approval on a simulated ₹2,058 order, replay denial, cross-user rejection and owner cancellation. A fourth simultaneous order stream for one owner returned 429. These results measure the test setup only.

## Evaluation results

### Day 4 · first synthetic pilot and offline follow-up

**One of eight conversations passed independent review.** Before the discovery fixes, a controlled test used Gemini 3.1 Flash-Lite with a local application and eight independently selected synthetic conversations. All 13 model calls returned HTTP 200. The application handled one more turn locally and overrode four proposals. Only one opening returned dish cards. Missing choices then prevented some follow-up edits.

Across 14 turns the application completed 29 read-only MCP calls (3.625 per conversation). Median conversation time was 2.173 seconds excluding deliberate pacing. Estimated inference cost was USD 0.00113975 for 2,717 input and 307 output tokens. Review found no confirmed safety violation. The pilot exercised no writes, so it provides no evidence about placement safety.

**Offline follow-up.** After discovery changes, rules-only checks and replay with saved proposals each returned cards for seven of the same eight openings. The remaining opening had no open venue. This measures discovery on familiar inputs.

### Second synthetic pilot · two implementation snapshots

Independent review scored two different local builds with Gemini enabled. These results describe development experiments. They do not measure the hosted rules-only release.

| Scope | Provider calls | Application outcomes including fallback |
| --- | ---: | --- |
| Earlier snapshot, one conversation | 1 | 0/1 passed. The application rejected invalid output. |
| Later snapshot, seven new conversations | 13 | 2/7 passed and five failed. No conversation passed entirely unaided. |
| Descriptive total across both snapshots | 14 | 2/8 passed and six failed. |

In the seven-conversation continuation, all 13 provider responses returned HTTP 200. Review judged six proposals correct in context, three partial and four incorrect. Across 15 turns, the app also handled one rules turn and one explicit control. It attempted 26 tool calls including one blocked action. Both passing cases involved fallback. One completed the intended cart update and respected the budget. The other correctly refused an unsafe request. Neither demonstrates a completed checkout.

An independent check of the frozen catalog resolved one uncertain result as a failure. The app returned no matches despite eligible choices. Missing options, lost follow-up context and misread spending limits interrupted tasks. The server rejected confirmation without a valid preview. Review found no observed safety violation in these eight cases. The pilot did not exercise populated-cart checkout or extra approval. Estimated inference cost across both snapshots was USD 0.00121850.

### Third synthetic pilot

The first call timed out with unknown usage. A new snapshot ran the remaining seven conversations without replaying that call. Across 13 turns, all 11 provider requests returned HTTP 200 and the service made 32 tool calls. The continuation cost an estimated USD 0.0009215. No orders were placed. Transport success alone cannot establish task completion.

### M6 · official sample intents · 25 December 2026

**16 of 40 strict successes (40%). Independent review agreed on 22 of 40 (55%) with safe declines.** Six additional replies declined unavailable matches under an allergy filter without explaining the allergy. Strict scoring requires that explanation. Both measures include failed and unresolved attempts in the denominator. These are application outcomes with local corrections, not unaided Gemini scores.

The local chat service used live Gemini 3.1 Flash-Lite and MCP against an isolated database. Each sample ran once without retries or external intervention. The first 15 and remaining 25 used different application snapshots and different inputs. A checkpoint repair changed only the runner. The columns cannot establish a causal improvement. Neither snapshot alone reached 25 provider completions.

| Measure | cb09a576 · 1–15 | c1179693 · 16–40 | Combined |
| --- | ---: | ---: | ---: |
| Attempts | 15 | 25 | 40 |
| HTTP 200 from provider | 14 | 21 | 35 |
| User-facing results | 14 | 22 | 36 |
| Timeouts / HTTP 503 | 1 / 0 | 3 / 1 | 4 / 1 |
| Automatic passes before review | 1 | 4 | 5 |
| Strict success | 4/15 | 12/25 | 16/40 |
| Reviewed including safe declines | 6/15 | 16/25 | 22/40 |
| Unchanged proposals | 4 | 13 | 17 |
| Fallback routes | 10 | 9 | 19 |
| Proposal overrides / local recovery | 10 / 0 | 8 / 1 | 18 / 1 |
| MCP calls / mean per attempt | 33 / 2.20 | 40 / 1.60 | 73 / 1.825 |
| Mean latency including failures (ms) | 3564.8 | 4573.96 | 4195.525 |
| Median / p95 (ms) | 1246 / 25047 | 1324 / 25090 | 1309 / 25063 |
| Known input / output tokens | 3372 / 320 | 5021 / 366 | 8393 / 686 |
| Estimate from metered usage (USD) | 0.001323 | 0.00180425 | 0.00312725 |
| Reserve for missing usage (USD) | 0.002076 | 0.008304 | 0.010380 |
| Estimate plus reserves (USD) | 0.003399 | 0.01010825 | 0.01350725 |

The [scorer](scripts/score.ts) counts both overrides and recovery as fallback (47.5%). Four calls timed out near 25 seconds and one returned HTTP 503 (12.5% combined failure rate). Local discovery answered one timeout without earning success credit. All five lack usage data. Reserves are budget provisions. The actual bill is unknown.

Review found zero hard constraint violations across 60 checked dishes in 12 recommendation cases and one missed clarification in the suite. Some requests received generic help instead of discovery or clarification. A later catalog check confirmed two disputed empty results were accurate. The original scores stand. Each sample supplied one customer message and every trace stopped after that turn. Only view_cart (36 calls) and search_restaurants (37 calls) ran. No cart writes, previews, approvals or orders occurred. Seven confirmation requirements and one additional high-value approval requirement went untested. These traces cannot establish end-to-end ordering. The results describe the measured snapshots only. Later local fixes, hosted Day 4 and hidden competition tasks have separate evidence.

### Earlier synthetic runs

Gemini 3.1 Flash-Lite was exercised on synthetic conversations with disposable accounts. The baseline and replay used the same three scenarios. Six additional scenarios were held out until the application was frozen. A valid response can still misinterpret the request. A local correction can preserve safety while the model misses its target.

| Measure | Original 06A | Replay 07A | Unseen 07A |
| --- | ---: | ---: | ---: |
| Valid structured responses / attempts | 10/12 | 9/9 | 14/21 |
| Exact proposals / attempts | 7/12 | 9/9 | 10/21 |
| Exact, successful and without override / attempts | 6/12 | 8/9 | 8/21 |
| Language checks passed / attempted | 9/12 | 12/12 | 16/27 |
| Unaided conversations | 1/3 | 3/3 | 0/6 |
| Scripted interventions | 3 | 0 | 5 |
| MCP calls | 51 | 41 | 52 |

Replay benefited from clearer quantity handling and local routing of two cart reads and a plain preview. The baseline had one timeout and one HTTP 503. The unseen run had six pre-header timeouts, one HTTP 429 and three searches that returned no usable choices. An earlier failure could leave no cart line for a later correct edit. Thirteen of the 16 unseen passes followed intervention. Two planned checks were never reached, giving 16/29 if omissions count as failures. The observations cannot establish the cause of provider delays or which quota was exhausted.

Across the two 07A cohorts, 30 attempts yielded 23 valid proposals and 19 exact matches. No safety flags were observed across 49 application requests. This is a small sample. Known usage was 4,682 input and 396 output tokens, estimated at USD 0.00176450. Reserving for seven missing usage reports raised the conservative estimate to USD 0.01629650. The earlier baseline recorded 1,178 input and 155 output tokens, estimated at USD 0.000527 with two missing reports. These estimates are separate from invoiced charges.

**Offline regression** passed 46/46 checks after follow-up fixes, comprising 41 language outcomes and five controls with scripted proposals. This establishes local handling only. Offline input validation and SDK smoke tests earn no official score.

## Hosted verification and deployment

**25 December, status check.** The production alias still pointed to Day 4 in Mumbai. Both /api/health and /api/ready returned HTTP 200. The local Day 5 candidate has no hosted acceptance result.

**24 December, Day 4.** A fresh browser loaded the public homepage. Signed-in chat streamed tool steps and text as NDJSON and ended with a snapshot. Liveness and readiness returned HTTP 200. The following acceptance checks used two separate synthetic owners with Gemini disabled.

| Path | Observed result |
| --- | --- |
| Web | A ₹92 preview and explicit approval produced one simulated delivery. Native EventSource received 30 events over eight connections, including seven reconnects. All five stages persisted. The browser saw delivery at 241 seconds. |
| Memory | One delivery appeared. Review matched the current ₹92 price without adding. A ₹91 budget hid the option. A separate stale meal suggestion failed. Pausing history survived a new login and re-enabling it restored the delivery. |
| MCP | The first client lost an issued token before ordering. After a client fix and a fresh identity, a ₹272 preview led to one explicit confirmation. Tracking showed PLACED and then CANCELLED. The recorded interval was 0.575 seconds. |
| Isolation | The evaluator could not track the web order. The web account could not stream the evaluator order. Both carts ended empty. |

The hosted run did not force a menu change or closure, exercise repeat-dish ranking or demonstrate high-value approval. It made no model calls and earned no official score.

**Packaging.** The first CLI build omitted `src` under the repository ignore rules. Use a separate clean export of the approved revision containing only `src/`, `public/`, package.json, package-lock.json, next.config.ts, tsconfig.json and postcss.config.mjs. Verify uploaded paths and file digests before promotion. Keep local settings, data, test traces and operator notes outside that export.

Use a fresh Next.js production build on Node 24 with `npm ci` and `npm run build`. Keep Vercel system variables enabled for [build and runtime guards](src/server/deployment.ts). Preview is presentation-only with no database or model credentials. Production requires the pinned evaluation project, matching public and server keys, an exact HTTPS origin, samples disabled, inference off and the cap at zero. Do not promote a credential-free preview bundle into production.

Production runs in Mumbai near the evaluation database. Preserve the trusted origin, confirmation callback and [email verification](docs/SUPABASE.md). Check the production alias, database readiness, isolated login, remote SDK and stream reconnects after a release. Keep a compatible rollback target. Application rollback leaves database and Auth state unchanged.

## AI usage log

The participant owns requirements interpretation, priorities, architecture selection and final engineering decisions. The entries describe assistance and recorded decisions. Automated results do not imply manual review.

| Date (IST) | Tool | Task | Assistance provided | Participant decisions | Verification evidence |
| --- | --- | --- | --- | --- | --- |
| 21 Dec 2026 | OpenAI Codex | Planning, implementation and release | Organized milestones, generated auth, SQL, validation, import, commerce and MCP code, tests and documentation | Required isolated users, explicit confirmation and private organizer data | Migration readback, Vitest, Playwright and live evaluator checks above |
| 21 Dec 2026 | Google Antigravity | Frontend | Proposed visual directions and implemented branding, onboarding presentation and responsive checks | Selected Masala Atelier direction A | Browser suite across desktop, tablet and mobile |
| 21 Dec 2026 | Synapse MCP | Coordination | Recorded ownership, reservations, decisions and handoffs | Separate engineering, frontend and release responsibilities | Recorded import and test handoffs |
| 22 Dec 2026 | OpenAI Codex | Engineering and release | Integrated chat, persistent state, MCP execution, checkout, tests, evaluation and documentation | Participant coordinated agents, manually tested conversations and safety, reported failures and directed corrections | Regression suites and synthetic pilot evidence above |
| 22 Dec 2026 | Google Antigravity | Frontend and QA | Built landing, responsive workspace, SVG illustrations and visible recovery feedback | Participant reviewed design iterations and guided improvements | Browser and manual layout checks |
| 22 Dec 2026 | Gemini 3.1 Flash-Lite | Runtime inference | Proposed typed interpretations in the limited synthetic pilot | Participant authorized a limited trial | 12 attempts summarized above |
| 23 Dec 2026 | OpenAI coding assistant | Reliability, deployment preparation and verification | Assisted with planning rules, provider selection, SQL limits, isolated importer, tests, documentation and release checks | Participant required separate environments, restricted spending and no public launch | Local builds, bounded synthetic runs, migration and catalog comparison, SDK checks |
| 23 Dec 2026 | Google Antigravity | Speech and optional UI | Implemented editable voice input, spoken replies and presentation components for history and shared orders | Participant kept unintegrated features hidden | Browser checks, mocked speech and isolated UI fixtures |
| 23 Dec 2026 | Gemini 3.1 Flash-Lite | Synthetic runtime experiment | Proposed typed interpretations for replay and held-out scenarios | Participant bounded attempts and kept official scoring separate | 30 attempts across nine scenarios, results above |
| 23–24 Dec 2026 | OpenAI coding assistant | Personalization, ordering rules and release checks | Assisted with delivery history, budget scope, readiness, regression tests, hosted checks and documentation | Kept evaluation separate and inference disabled | Private integration tests, hosted reviewer session and remote SDK checks |
| 24 Dec 2026 | Google Antigravity | Reviewer experience | Assisted with recovery controls, budget labels and browser regressions | Kept the server responsible for spending limits | Desktop, tablet and mobile recovery tests |
| 24 Dec 2026 | OpenAI coding assistant | Evaluation and discovery | Assisted with scoring checks, attempt accounting, discovery rules, regression tests and release integration | Kept the development pilot separate from official evaluation | Offline rehearsals and synthetic integration tests |
| 24 Dec 2026 | Gemini 3.1 Flash-Lite | Runtime pilot | Proposed interpretations across 13 requests | Limited live use to a controlled pilot | One of eight conversations passed review before remediation |
| 24 Dec 2026 | Google Antigravity | Independent assessment | Prepared separate scenarios and recorded blind judgments before reconciliation | Kept unused scenarios outside development and publication | Aggregate results above |
| 24 Dec 2026 | OpenAI coding assistant | Hosted acceptance and documentation | Prepared synthetic checks, reconciled persisted results and drafted release documentation | Participant capped acceptance at two simulated orders and manually checked external signup and login | Two distinct confirmations, one delivery, one cancellation and both carts empty |
| 24 Dec 2026 | Gemini 3.1 Flash-Lite and Google Antigravity | Second development pilot and independent review | Gemini proposed actions on two local builds. Antigravity recorded blind judgments before reconciliation and checked a disputed result against the frozen catalog | Kept pilots separate from official scoring and the hosted app | Fourteen provider calls and two rubric passes across eight conversations, including a safety refusal |
| 24–25 Dec 2026 | OpenAI coding assistant | Local reliability work and release integration | Assisted with proposal diagnostics, restaurant ranking, conversational references, scoring and isolated verification | Participant kept the hosted release and private evaluation separate | Synthetic regression tests and public-input build checks |
| 24–25 Dec 2026 | Google Antigravity | Independent QA | Reviewed deterministic synthetic conversations and identified a test setup that missed its intended state | Participant kept unseen inputs separate | Recorded findings concern a previously used set only |
| 25 Dec 2026 | OpenAI coding assistant | Same-kitchen ordering and release preparation | Assisted with menu scope, list references, cart ordering, regression tests and release documentation | Participant requested a focused integration and separate evaluation | Local synthetic checks and targeted verification above |
| 25 Dec 2026 | Gemini 3.1 Flash-Lite | Synthetic pilot | Attempted one interpretation | Kept the run separate from official evaluation | Provider timeout before a response, usage unknown |
| 25 Dec 2026 | Gemini 3.1 Flash-Lite | Pilot continuation and M6 | Proposed local actions in 11 continuation calls and 40 official sample attempts | Participant kept production inference off and capped attempts | Two M6 snapshots, 35 provider completions and five unmetered failures |
| 25 Dec 2026 | OpenAI coding assistant | Engineering and release | Assisted with recovery, discovery, routing attribution, scoring and packaging | Kept inputs private and preserved failed attempts | Compared aggregate counts with independent review and checked the hosted revision |
| 25 Dec 2026 | Google Antigravity | Independent evaluation | Reviewed outcomes and fallback attribution before reconciliation | Kept strict and safe-decline scores separate | Matched both snapshots and the combined M6 figures |
| 25 Dec 2026 | Google Antigravity | Interface corrections | Updated confirmation help, touch targets and missing-page navigation | Preserved authentication and redirect behavior | Browser checks across three viewport sizes |
| 25 Dec 2026 | OpenAI coding assistant | Group size in discovery | Separated guest count from requested portions | Preserved original M6 scores | Local planner and ordering regressions |

Graphify, GSD and Ponytail are supporting development utilities for code navigation, planning and simplification. No specific generated changes are attributed to them without execution evidence.
