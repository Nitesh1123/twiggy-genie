# Twiggy Genie

Twiggy Genie helps diners filter Indian dishes by diet, allergens, city and budget.  
The web app saves preferences and shows why sample dishes qualify or fail.  
REST and MCP clients can search menus, edit a cart and confirm a simulated order.

## Reviewer guide · 21 December 2026

| Status | Scope |
| --- | --- |
| VERIFIED | Guest preview, email/password accounts, private profiles and evaluator isolation in development |
| VERIFIED | Seven migrations, official development import, 11 REST operations and eight MCP tools. Tracking simulates delivery. |
| IN PROGRESS | Connecting browser ordering screens to the services |
| PLANNED | Gemini conversations, streaming updates and scored agent evaluations |
| BLOCKED | Public demo, incognito check and reviewer login pending deployment and account provisioning |

Next.js App Router renders React pages with Tailwind. TypeScript and Zod define boundaries for HTTP and MCP. Both transports call the same commerce rules and Supabase PostgreSQL transactions. See [architecture and diagrams](ARCHITECTURE.md).

## Local setup

Use Node 24 and npm. From a clean checkout run

```sh
npm ci
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Open [the home page](http://127.0.0.1:3000). No login is needed to change a budget, compare Matches and Excluded or save a tab-local draft. The six sample dishes are separate from the official catalog.

For connected use, copy `.env.example` to `.env.local` if absent, fill in the settings and restart Next. Never put a server key in a public variable.

| Variable | Use |
| --- | --- |
| NEXT_PUBLIC_SUPABASE_URL | Project API URL |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | Public client key for that project |
| SUPABASE_SECRET_KEY | Server only, for evaluator provisioning, commerce and operator scripts |
| GEMINI_API_KEY | Optional server configuration for future inference |
| SHOW_SAMPLE_MENU | Development preview enabled by default. Set to true explicitly to show samples in production. |

Use a dedicated Supabase test project. On a fresh database apply the seven SQL files in `supabase/migrations` in ascending filename order through the SQL editor. On an existing project compare migration history first. Configure email authentication, the local site URL, allowed redirects and the confirmation template in the [Supabase guide](docs/SUPABASE.md).

**Test login** — Create a disposable account at [/login](http://127.0.0.1:3000/login), confirm the email, sign in and save a profile at `/profile`. No shared account is provisioned. Engineering tested generated confirmation links. Public inbox delivery remains unverified.

## Private catalog

Authorized participants place `README.md`, `restaurants.json`, `restaurants.csv`, `dishes.json`, `dishes.csv` and `intents.json` directly in `data/twiggy_genie_v1/`. Keep this directory out of Git. Run `npm run data:validate` offline first. The seed script restricts writes to the designated development host. A fresh independent project cannot run this seed unchanged.

On that authorized host run `npm run db:seed`, repeat to check idempotence, then run `npm run db:verify`. Engineering verified 120 restaurants and 3,000 dishes across six cities, full readback and zero changes on the second import. The 40 intent records are evaluation inputs. Keep expectations outside the agent. See [import details](docs/IMPORT.md).

## API and MCP quick start

`GET /api/health` checks process liveness. Send JSON to `POST /api/eval/token` on the connected local server without cookies.

```json
{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}
```

Each success creates a fresh evaluator and returns a `token` valid for 24 hours. Keep it in memory. Configure a Streamable HTTP MCP client with `http://127.0.0.1:3000/mcp` and `Authorization: Bearer <token>` on every POST. Initialize, list tools, then call `search_restaurants` and `get_menu`. Use `view_cart` to get the revision for `add_to_cart`. Present `preview_order` to the user before `place_order`. Require explicit confirmation and separate approval above ₹2,000. Follow with `track_order` or `cancel_order` while eligible. See [all HTTP paths, schemas and errors](docs/API-CONTRACT.md).

## Verification

```sh
npm run verify
npx playwright install chromium --only-shell
npm run test:e2e
npm run test:mcp
npm run check:secrets
```

Verification runs lint, type checks, Vitest and a production build. Browser tests use the build on port 3100 with samples and disabled provider access. Public runs skip private catalog cases. With a running authorized test server, `npm run test:live` and `npm run smoke:eval` create persistent test identities.

Engineering recorded 33 tests and 12 browser checks on Day 1, then 54 tests with private inputs and 18 browser checks at the commerce checkpoint. The hosted rehearsal exercised eight tools and cancelled a test order. **Zero scored AI attempts** so far. Accuracy, violations, latency and cost remain unmeasured. Review [security limits](docs/SECURITY.md) before deployment.

## AI usage log

The participant owns requirements interpretation, priorities, architecture selection and final engineering decisions. The entries describe assistance and recorded decisions. Automated results do not imply manual review.

| Date (IST) | Tool | Task | Assistance provided | Participant decisions | Verification evidence |
| --- | --- | --- | --- | --- | --- |
| 21 Dec 2026 | OpenAI Codex | Planning, implementation and release | Organized milestones, generated auth, SQL, validation, import, commerce and MCP code, tests and documentation | Required isolated users, explicit confirmation and private organizer data | Migration readback, Vitest, Playwright and live evaluator checks above |
| 21 Dec 2026 | Google Antigravity | Frontend | Proposed visual directions and implemented branding, onboarding presentation and responsive checks | Selected Masala Atelier direction A | Browser suite across desktop, tablet and mobile |
| 21 Dec 2026 | Synapse MCP | Coordination | Recorded ownership, reservations, decisions and handoffs | Separate engineering, frontend and release responsibilities | Recorded import and test handoffs |

Graphify, GSD and Ponytail are supporting development utilities for code navigation, planning and simplification. No specific generated changes are attributed to them without execution evidence.
