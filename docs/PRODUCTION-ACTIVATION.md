# Production AI activation runbook

This runbook prepares controlled activation of hosted conversational inference on **Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`)** under verified Free Tier quota bounds while preserving all deterministic commerce, safety, confirmation and rollback boundaries. Do not deploy, apply migrations or enable inference without explicit operator authorization.

## 1. Free-tier eligibility and enforced safeguards

- **Verified model & pacing:** `gemini-3.1-flash-lite` completed `38/38` HTTP `200` official M6 continuations (`FINAL-21`) at `<= 9.21 RPM` (`6,516 ms` minimum inter-request gap, `0` timeouts/`503`s, `0` detected hard violations across `85` recommendation appearances / `82` unique dishes in combined Day 5 M6; independently audited in `FINAL-22`). Because the local SQLite ledger does not prove provider billing tier or invoice charges, verify in **Google AI Studio / Cloud Billing** that the single production key belongs to an unbilled Free Tier project before enabling inference.
- **Durable server-side quotas (`supabase/migrations/20261225160000_free_tier_ai_guards.sql`):**
  - **Fail-closed operator switch:** `twiggy_private.inference_gate.enabled` defaults to `false` and is writable only by privileged SQL (denied to `anon`, `authenticated` and `service_role`).
  - **Global 10 RPM:** Serialized under `pg_advisory_xact_lock(45891181)` against `twiggy_private.requests` (`interval '1 minute'`).
  - **Global 100 requests / rolling 24 hours:** Enforced in both PostgreSQL (`least(100, greatest(0, limit))`, clamping any higher caller value) and `src/server/agent/chat.ts`.
  - **Per-user 50 requests / rolling 24 hours:** Enforced per authenticated principal in PostgreSQL.
  - **Schema compatibility:** Adds zero tables so `public.eval_import_ready()` (`16` RLS-enabled tables) and Day 5 `da382a3` remain backward-compatible.
- **No key rotation or paid provider fallback (`src/server/deployment.ts`, `src/server/agent/gemini.ts`):**
  - Hosted builds and runtime fail closed if `GROQ_API_KEY`, `GROK_API_KEY` or any `NEXT_PUBLIC_*(GEMINI|GROQ|GROK|SUPABASE_SECRET|SERVICE_ROLE)*` variable is set.
  - When `TWIGGY_AI_ENABLED=true` in production, `checkDeployment` requires **exactly one** Gemini key configured (rejects dual-key setups), pins `GEMINI_MODEL` to absent or `gemini-3.1-flash-lite`, and requires `TWIGGY_AI_DAILY_CALLS` to be an integer in `1..100`.
  - `geminiConfig()` resolves one slot once and never retries across keys or alternate providers.
- **Unpaid-inference data boundary (`src/server/agent/provider.ts`, `src/server/agent/chat.ts`):**
  - `hints()` sends only coarse booleans/counts (`options`, `focus`, `cart`, `clarifying`, `pending`, `order`) plus `sort`/`minutes`/`spicy` — never user IDs, emails, profiles, catalog strings, descriptions, order IDs or bearer tokens.
  - Hardened `redact()` scrubs tokens/JWTs (`Bearer`, `tg_`, `sb_secret_`, `sb_publishable_`, `AIza`, `AQ.`, `gsk_`, `xai-`, `ghp_`, `sk-`, `eyJ...`), emails, UPI IDs, phone numbers, Aadhaar, card numbers, PAN, 6-digit PIN codes, OTP/CVV, names, apartment/flat/house numbers, addresses and passwords before dispatch and turn persistence.
  - Pure-PII messages (zero non-private text remaining after redaction) bypass inference completely (`calls: 0`, zero quota consumed).
- **Safe deterministic fallback & commerce integrity:**
  - Authoritative local routes (cart reads, balance, estimates, tracking, plain previews and explicit approval controls) run locally with `calls: 0` regardless of AI availability or quota exhaustion.
  - Transient Gemini failures (`timeout`, `quota`, `unavailable`, `transport`) fall back only for read-only discovery (`search`, `restaurants`), with zero automatic retries, cart mutations or approvals.
  - Server-side RLS, integer paise, eligibility checks, transactional `place_order` and two-stage high-value `>₹2,000` approvals are untouched.

## 2. Clean deployment package manifest

Never deploy directly from a mixed working tree containing private datasets, logs or `.env.local`. Build an isolated clean export of the approved Git revision containing **only**:

- `src/`
- `public/`
- `package.json`
- `package-lock.json`
- `next.config.ts`
- `tsconfig.json`
- `postcss.config.mjs`

Explicitly **exclude** from the deployment export:

- `.env*`, `.tools/`, `data/`, `.twiggy/`, `tests/`, `scripts/`, `docs/`, `.next/`, `node_modules/`, coverage/screenshots/artifacts.

Before uploading, compare SHA-256 digests of every exported file against the approved revision and run `npm run check:secrets` (`0` source matches, `0` browser asset leaks).

## 3. Production configuration checklist (no secrets stored here)

### Database prerequisite (evaluation project `eonzbjzrxzsrdavvmfpx`)

1. Inspect the existing remote migration ledger read-only; **never replay** the nine already-applied migrations (see [SUPABASE.md](SUPABASE.md)).
2. Apply **only** `supabase/migrations/20261225160000_free_tier_ai_guards.sql` under explicit operator approval.
3. Verify read-only:
   - `select public.eval_import_ready();` returns `true`.
   - `select enabled from twiggy_private.inference_gate;` returns `false`.
   - `select pg_get_functiondef('public.commerce_chat(uuid,text,uuid,uuid,jsonb)'::regprocedure);` shows the `10` RPM, `100` global/24h and `50` per-user/24h guards.

### Vercel Production environment variables (`bom1`)

| Variable                                           | Required production value / rule                                                    |
| -------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`                         | `https://eonzbjzrxzsrdavvmfpx.supabase.co`                                          |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`             | Matching `sb_publishable_*` key for `eonzbjzrxzsrdavvmfpx`                          |
| `SUPABASE_SECRET_KEY`                              | Server-only `sb_secret_*` key for `eonzbjzrxzsrdavvmfpx`                            |
| `TWIGGY_PUBLIC_ORIGIN`                             | `https://twiggy-genie-bice-five.vercel.app` (exact HTTPS origin, no trailing slash) |
| `SHOW_SAMPLE_MENU`                                 | `false`                                                                             |
| `TWIGGY_AI_ENABLED`                                | `true` (activation build) or `false` (rules-only hold)                              |
| `TWIGGY_AI_DAILY_CALLS`                            | `100` when `TWIGGY_AI_ENABLED=true`, else `0`                                       |
| `GEMINI_MODEL`                                     | `gemini-3.1-flash-lite`                                                             |
| `GEMINI_KEY_SLOT`                                  | `1`                                                                                 |
| `GEMINI_API_KEY`                                   | Single verified Free Tier key ONLY (absent when `TWIGGY_AI_ENABLED=false`)          |
| `GEMINI_API_KEY_2`, `GROQ_API_KEY`, `GROK_API_KEY` | **Must be absent** in Vercel Preview and Production                                 |

### Staged activation sequence

1. Apply migration `20261225160000_free_tier_ai_guards.sql` while `twiggy_private.inference_gate.enabled = false`.
2. Deploy the verified clean export to Vercel Production (`bom1`) and confirm `checkDeployment` passes build and runtime.
3. Verify read-only endpoints:
   - `GET https://twiggy-genie-bice-five.vercel.app/api/health` → `200 {"status":"ok"}`
   - `GET https://twiggy-genie-bice-five.vercel.app/api/ready` → `200 {"status":"ready"}`
   - Unauthenticated `/api/chat`, `/api/ordering/personalization`, `/mcp` → `401`.
4. Confirm closed-gate behavior while `inference_gate.enabled = false`: an authenticated natural-language search returns `ai_unavailable` with `usage.calls === 0` while cart reads and deterministic previews still work.
5. Only after explicit launch authorization and verified `$0` Free Tier billing configuration in Google AI Studio, flip the database switch via privileged operator SQL:

```sql
update twiggy_private.inference_gate set enabled = true;
```

6. Run one read-only authenticated smoke query (no order placement) and verify `twiggy_private.requests` records `1` inference call.

## 4. Rollback procedures

- **Level 1 — Instant AI kill switch (< 5 seconds, zero redeploy):**
  Run privileged operator SQL on `eonzbjzrxzsrdavvmfpx`:
  ```sql
  update twiggy_private.inference_gate set enabled = false;
  ```
  All new Gemini dispatches fail closed immediately (`ai_unavailable`, `calls: 0`). Web pages, auth, MCP tools, cart edits, checkout confirmation and simulated tracking stay live.
- **Level 2 — Environment rollback to rules-only:**
  Set `TWIGGY_AI_ENABLED=false`, `TWIGGY_AI_DAILY_CALLS=0`, delete `GEMINI_API_KEY` in Vercel Production, and redeploy.
- **Level 3 — Instant Vercel alias rollback:**
  Reassign `twiggy-genie-bice-five.vercel.app` to the verified rules-only Day 5 deployment `dpl_GSZw7f6VzEqFXkg8SWhLxstVfBvB` (`da382a333557826143b4f60ac89f3f9b6f21f744`, `bom1`, `READY`). Because migration 10 keeps the exact `public.commerce_chat` signature and 16-table schema, `da382a3` remains compatible without rolling back the database.

## 5. Monitoring and quota verification

- **Service health:** Poll `GET /api/health` (`200`) and `GET /api/ready` (`200`).
- **Durable inference quota inspection (privileged SQL only, no prompt text stored here):**
  ```sql
  select
    (select enabled from twiggy_private.inference_gate) as gate_enabled,
    count(*) filter (where inference and started >= now() - interval '1 minute') as global_1m_rpm,
    count(*) filter (where inference and started >= now() - interval '24 hours') as global_24h_calls
  from twiggy_private.requests;

  select owner_id, count(*) as owner_24h_calls
  from twiggy_private.requests
  where inference and started >= now() - interval '24 hours'
  group by owner_id
  order by owner_24h_calls desc
  limit 10;
  ```
- **External billing & quota check:** Monitor Google AI Studio Free Tier RPM/RPD counters and confirm Cloud Billing stays unlinked / `$0.00`. Trigger **Level 1 rollback** immediately on unexpected billing activity, sustained `429`/`503` errors or anomalous traffic.
- **Secret hygiene:** Run `npm run check:secrets` on every candidate build before promotion (`0` source matches, `0` browser asset leaks).

## 6. Reviewer access procedures

- **Guest preview (no login required):** Direct reviewers to `https://twiggy-genie-bice-five.vercel.app` and `/preferences` to inspect Masala Atelier UI, 44px mobile controls and sample guardrail filtering.
- **Authenticated web review:** Until custom SMTP is verified for external inboxes, provision one isolated preconfirmed reviewer account via privileged Supabase Auth administration and deliver its temporary credentials strictly out-of-band (never in Git, README, issues, screenshots or chat logs). Revoke/delete temporary reviewer access after judging.
- **Remote MCP and API review (cookie-free):** Reviewers generate an isolated 24-hour bearer token via `POST https://twiggy-genie-bice-five.vercel.app/api/eval/token` (admitted up to `120/min` and `1,000/24h`) and pass `Authorization: Bearer <token>` to `POST /mcp` or `POST /api/chat`.
- **Evaluator cleanup:** After review, preview expired rows via privileged `select twiggy_private.retire_evaluators(false);`, then apply only with explicit approval via `select twiggy_private.retire_evaluators(true);`.
- **Unpaid-inference privacy guidance:** Advise reviewers not to enter real personal names, phone numbers, emails, payment details or home addresses in chat; orders are simulated with no payment or delivery dispatch.
