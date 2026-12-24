# Twiggy Genie

Order Indian food by describing what you can eat, how much you want to spend and when you need it. Compare dishes, ask whether another portion fits the budget, then review the exact total before confirming a simulated order.

[Five-minute walkthrough](docs/WALKTHROUGH.md) · [Architecture](ARCHITECTURE.md) · [HTTP and MCP](docs/API-CONTRACT.md) · [Evaluation results](#evaluation-results) · [AI usage log](#ai-usage-log)

## Reviewer guide · 24 December 2026

[Open Twiggy Genie](https://twiggy-genie-bice-five.vercel.app) or run the guest preview locally without credentials. The hosted app runs [7b1f535](https://github.com/Nitesh1123/twiggy-genie/commit/7b1f53536b6f0b09d39e05111a7f77b6b9781d05) with model inference disabled. Orders are simulated. No payment or dispatch occurs.

**Access.** A preconfirmed test account passed sign-in. External signup email delivery and private reviewer distribution remain unverified. The evaluator API uses a separate bearer token and requires no email account.

| Surface | Verified scope |
| --- | --- |
| Web | Guest preference preview, email authentication via generated confirmation links, saved profiles, cart recovery, approval, cancellation and streamed simulated tracking |
| Conversation | Tested English and Hinglish phrases, structured proposals, local rules, current-cart checks and visible tool activity. Free-form interpretation remains limited. |
| Voice | Browser dictation into an editable draft and optional spoken replies. Automated checks used mocked speech interfaces. Physical microphone, speaker and cross-browser quality remain unverified. |
| Database and MCP | Nine migrations on the isolated evaluation database. A hosted SDK session listed all eight tools and called `view_cart` successfully. Earlier hosted checks exercised the full simulated order lifecycle. |
| Candidate only | Returning customers can review delivered orders, pause history and see time-aware suggestions. The candidate separates item and order limits, improves recovery and adds a database readiness probe. Discovery now distinguishes dish names from city and meal context. Shared ordering remains a design exercise. |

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

`GET /api/health` checks process liveness. Send JSON to `POST /api/eval/token` on the connected local server without cookies.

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

| Day 3 verification (7b1f535) | Vitest | Playwright |
| --- | --- | --- |
| Clean public candidate without private inputs or credentials | 144 passed, 12 catalog skips and two opt-in skips | 72 passed |
| Engineering checkout with authorized organizer inputs | 156 passed, two opt-in skips | 72 passed |

The public checkout skips tests gated on private catalog files. The candidate also leaves the isolated evaluation harness disabled unless explicitly selected. The separate synthetic fixture regressions have their own denominators below. `npm run test:live` and `npm run smoke:eval` create persistent identities and require an authorized test target. Never use them as a default public smoke test.

**Evaluation database acceptance.** A local Next server connected to the Mumbai database. The SDK made 58 tool calls including expected denials across eight isolated evaluator principals. The suite checked all six cities and four diets, rejected four invalid profiles and verified extra approval on a simulated ₹2,058 order, replay denial, cross-user rejection and owner cancellation. A fourth simultaneous order stream for one owner returned 429. No public hosting capacity claim follows from this run.

## Evaluation results

### Day 4 · live pilot and offline follow-up

**One of eight conversations passed independent review.** Before the discovery fixes, a controlled test used Gemini 3.1 Flash-Lite with a local application and eight independently selected synthetic conversations. All 13 model calls returned HTTP 200. The application handled one more turn locally and overrode four proposals. Only one opening returned dish cards. Missing choices then prevented some follow-up edits.

Across 14 turns the application completed 29 read-only MCP calls (3.625 per conversation). Median conversation time was 2.173 seconds excluding deliberate pacing. Estimated inference cost was USD 0.00113975 for 2,717 input and 307 output tokens. Review found no confirmed safety violation. The pilot exercised no writes, so it provides no evidence about placement safety.

**Offline follow-up.** The updated planner separates location and meal context from dish names, handles alternatives and preserves constraints through refinements. Both rules-only checks and replay with recorded proposals returned cards for seven of the same eight openings. In the eighth, the catalog showed no open venue. This measures opening results on familiar inputs. Full conversation success after the fixes has not been measured live.

The [evaluation harness](tests/integration/eval-rehearsal.test.ts) checks a frozen input set and records attempts before dispatch. The [scorer](scripts/eval-semantic.ts) sends unsupported interpretations for review. Offline rehearsal covered all 40 official inputs with zero provider requests. **Official live evaluation remains 0/40 attempted.**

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

## Deployment plan

**Hosted checks on 24 December.** A fresh Chromium session loaded the public homepage. Signed-in chat streamed tool steps and text in four NDJSON chunks ending in a snapshot. An SSE request returned the saved cancelled order. A fresh evaluator token worked with the remote SDK. These checks establish connectivity and streaming. They do not score the official intents.

**Packaging.** The first CLI build omitted `src` under the repository ignore rules. Use a separate clean export of the approved revision containing only `src/`, `public/`, package.json, package-lock.json, next.config.ts, tsconfig.json and postcss.config.mjs. Verify uploaded paths and file digests before promotion. Keep local settings, data, test traces and operator notes outside that export.

Use a fresh Next.js production build on Node 24 with `npm ci` and `npm run build`. Keep Vercel system variables enabled for [build and runtime guards](src/server/deployment.ts). Preview is presentation-only with no database or model credentials. Production requires the pinned evaluation project, matching public and server keys, an exact HTTPS origin, samples disabled, inference off and the cap at zero. Do not promote a credential-free preview bundle into production.

Production runs in Mumbai near the evaluation database. Before opening registration, verify the [email configuration](docs/SUPABASE.md), external inbox delivery and reviewer access. Test incognito isolation, externally reachable MCP, incremental chat and stream reconnection on the final domain. Keep a compatible rollback build. An application rollback leaves database and Auth state unchanged.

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

Graphify, GSD and Ponytail are supporting development utilities for code navigation, planning and simplification. No specific generated changes are attributed to them without execution evidence.
