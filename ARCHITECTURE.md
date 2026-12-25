# Twiggy Genie architecture

## Application and trust boundaries

```mermaid
flowchart LR
  Browser --> Pages[Next.js pages and server actions]
  Mic[Optional browser speech] --> Draft[Editable text draft]
  Draft -->|Explicit Send| Pages
  Pages --> Agent[Authenticated chat]
  Agent --> Admission[PostgreSQL admission and model reservations]
  Admission --> PG
  Agent --> SDK[In-process MCP client and tools]
  SDK --> Core
  Agent --> Threads[Private threads and requests]
  Threads --> PG
  Pages --> Auth[Supabase Auth]
  Pages -->|customer session| Profiles[Profiles under RLS]
  Client[External client] --> REST[Commerce HTTP]
  Client --> MCP[POST /mcp]
  REST --> Gate[Resolve principal and reserve capacity]
  MCP --> Gate
  Gate --> Core[Shared commerce service]
  Profiles --> PG[(PostgreSQL)]
  Core -->|service RPCs| PG
```

Guests preview samples at /preferences. Signed-in users need a saved profile for /order. Next.js keeps request-bound server rendering and client form state in one project. This reduces duplicated routing but requires strict separation of server keys and browser code. TypeScript catches internal mismatches. Zod checks actual requests at runtime. Supabase supplies Auth and managed PostgreSQL at the cost of dependencies on its roles, cookies and RPC conventions.

## Data model · verified schema

```mermaid
erDiagram
  AUTH_USERS o|--o| APP_USERS : customer
  APP_USERS ||--o| PRIVATE_THREADS : owns
  PRIVATE_THREADS ||--o{ PRIVATE_REQUESTS : deduplicates
  APP_USERS ||--o| PROFILES : preferences
  APP_USERS ||--o| EVAL_IDENTITIES : evaluator
  EVAL_IDENTITIES ||--o| EVAL_TOKENS : credential
  RESTAURANTS ||--o{ MENU_ITEMS : lists
  APP_USERS ||--o| CARTS : owns
  CARTS ||--o{ CART_ITEMS : contains
  MENU_ITEMS ||--o{ CART_ITEMS : references
  CARTS ||--o{ ORDER_CONFIRMATIONS : previews
  ORDER_CONFIRMATIONS ||--o| ORDERS : authorizes
  APP_USERS ||--o{ ORDERS : owns
  ORDERS ||--|{ ORDER_ITEMS : snapshots
  MENU_ITEMS ||--o{ ORDER_ITEMS : references
  ORDERS ||--|{ ORDER_STATUS_HISTORY : records
```

Auth users live outside the 12 public tables. The [first three migrations](supabase/migrations/) establish the schema, import and ownership protections. Four commerce migrations extend the catalog, reads, cart and checkout. The [eighth migration](supabase/migrations/20261221174356_agent_sessions.sql) adds two RLS tables in twiggy_private with browser grants revoked. The [ninth migration](supabase/migrations/20261223104100_deployment_guards.sql) adds traffic reservations and the operator inference switch. All 12 public and four private application relations have RLS in the evaluation database. Composite references bind confirmations to the same owner and total. The placement transaction supplies the first line and history event. RLS protects ordinary clients. Privileged operations still need explicit owner checks because the service role can bypass RLS.

## Authentication · verified generated-link flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Next.js
  participant A as Supabase Auth
  participant D as Database
  B->>N: Sign up or sign in
  N->>A: Validated credentials
  opt Confirmation required
    B->>N: Confirm fragment token on click
    N->>A: verifyOtp
  end
  A-->>N: Session on success
  N-->>B: Session cookies
  B->>N: Profile request
  N->>A: getClaims and refresh when needed
  N->>D: Upsert under verified subject and RLS
```

The [proxy](src/proxy.ts) propagates refreshed cookies to the request and response. [Principal resolution](src/server/auth/principal.ts) checks the authenticated role and subject. [Profile save](src/features/profile/save.ts) validates again and derives ownership on the server. A guest draft stays in sessionStorage.

## Evaluator provisioning · verified

```mermaid
flowchart LR
  POST[POST /api/eval/token] --> V{16 KiB and strict profile}
  V -->|invalid| Reject[400 or 413]
  V -->|valid| R[32 random bytes]
  R --> RPC[issue_eval with SHA-256 digest and profile]
  RPC -->|success| T[Return opaque token once]
  RPC -->|quota reached| Limited[429]
  RPC -->|failure| F[503]
  T --> Lookup[Bearer digest lookup]
  Lookup --> Check{Unexpired and unrevoked}
  Check -->|yes| Subject[Evaluator ID]
  Check -->|no| Deny[401]
```

[Token code](src/server/auth/evaluation.ts) creates a fresh identity without an Auth login. The database stores the digest. A supplied invalid bearer fails even if a browser cookie exists. Treat the raw credential as sensitive throughout its 24-hour lifetime.

## Commerce · verified

```mermaid
flowchart TD
  Transport[HTTP or MCP] --> Execute[execute with resolved ID]
  Execute --> Schema[Validate operation input]
  Schema --> Snapshot[commerce_read]
  Snapshot --> Rules[City, opening hours, diet, allergens and budget]
  Rules --> Read[Search or menu results]
  Rules --> Write[Versioned cart or checkout RPC]
  Write --> Conflict[Conflict requires fresh read]
  Write --> Success[Updated state]
```

[Shared services](src/server/commerce/service.ts) use a city snapshot to keep checks consistent. Larger catalogs would increase payload size. Structured flags govern eligibility. Missing safety evidence can exclude a dish, and prose cannot override that decision. Constraints can tighten a profile. Integer paise keep additions and thresholds exact. The profile boundary accepts rupees while commerce amounts use paise.

## MCP · verified

```mermaid
flowchart LR
  SDK[Streamable HTTP client] --> Gate[POST /mcp origin and bearer checks]
  Gate --> Tools[Eight SDK tools]
  Tools --> Z[Shared typed schemas]
  Z --> Execute[Commerce service]
  Execute --> Result[Structured result or failure]
  Result --> SDK
```

The [route](src/app/mcp/route.ts) is stateless. Every call authenticates again. [Tool adapters](src/server/mcp/tools.ts) reuse service checks, trading protocol overhead for consistent behavior across clients. REST has separate edit routes. MCP multiplexes these edits through add_to_cart. See the [operation map](docs/API-CONTRACT.md).

## Confirmation · verified

```mermaid
flowchart TD
  Cart --> Preview[Snapshot revision, prices and versions]
  Preview --> Ask{Explicit confirmation}
  Ask -->|no| Stop[No order]
  Ask -->|yes| Cost{Above 200000 paise}
  Cost -->|yes| Extra{Separate approval}
  Extra -->|no| Stop
  Extra -->|yes| Lock[Lock and revalidate]
  Cost -->|no| Lock
  Lock -->|expired, used, changed or wrong owner| Reject[Reject placement]
  Lock -->|valid| Tx[Consume once, write order and lines, clear cart]
  Tx --> Placed[PLACED and initial history]
  Placed --> Poll[Tracking advances simulated status on read]
  Placed --> Cancel[Cancel only while PLACED or ACCEPTED]
```

The [checkout migration](supabase/migrations/20261221170741_checkout.sql) makes placement atomic. A five-minute ticket and row locks add contention but prevent two clients consuming the same approval. Polling avoids a background job. No actual dispatch occurs. In chat, the UI receives a nonce instead of the ticket. Approval checks phase, nonce, expiry, revision, warnings and total. Above the threshold the first approval rotates the nonce and enters the extra phase without placing. The second must match the new nonce. External MCP clients handle the preview ticket directly.

## Conversation and tool execution

```mermaid
sequenceDiagram
  participant W as Workspace
  participant H as Chat handler
  participant D as PostgreSQL
  participant G as Gemini
  participant M as In-process MCP
  W->>H: POST message or typed action
  H->>D: commerce_chat begin with verified owner
  D-->>H: Thread state and exclusive turn lease
  opt Enabled language route within quota
    H->>D: Reserve metered attempt
    H->>G: Redacted message and criteria
    G-->>H: Proposed interpretation
  end
  H->>H: Validate and resolve intent or ask for clarification
  H->>M: view_cart and selected tools
  M->>D: Authorized reads or transactional changes
  H-->>W: Tool progress
  H->>D: Finish with bounded history
  H-->>W: Text chunks and terminal snapshot
```

[POST /api/chat](src/app/api/chat/route.ts) authenticates before parsing the strict body. The service-only RPC locks one thread per owner, rejects foreign thread IDs, duplicate request IDs and concurrent turns, and allows up to 20 starts per minute per owner. A 60-second lease spans work outside the database transaction. Beginning a turn removes stored approval until the lease holder safely finishes. State retains the latest 24 turn entries. Request IDs accumulate separately and need a retention plan.

[runTurn](src/server/agent/chat.ts) checks typed controls and [local intent rules](src/server/agent/planner.ts) first. Cart questions and simple previews can bypass inference. When the application permits inference, the database must also allow a reservation within the rolling budget. [Gemini](src/server/agent/provider.ts) receives filtered context and proposes one structured action. A schema validates the result. A local override of intent, quantity, index or budget counts as fallback. After a transient provider failure, local dish or restaurant search can proceed read-only if the turn is still active and has no control, balance request, pending approval or clarification. Other failures, including invalid proposals, surface as errors. There is no automatic provider retry or credential switch. The provider timeout is 25 seconds within a 35-second turn budget.

Treat user messages, model proposals and catalog strings as untrusted. Redaction is best effort. The model has no credentials for checkout. [References](src/server/agent/references.ts) map opaque choices to server records. Recommendations expire after five minutes. Cart reads precede discovery changes, so a budget question cannot accidentally rerun a stale search. Explicit heat filters require known values. A preference for new dishes cannot silently rewrite existing lines.

[connect](src/server/agent/mcp.ts) links an SDK client to a user-bound server via InMemoryTransport, avoiding a loopback HTTP hop. A turn allows up to eight tool invocations. The same tool definitions serve external clients. The shared service verifies safety and prices before writes, then SQL compares locked versions. The chat lease and the checkout transaction protect different operations.

### From language to a safe edit

[Language rules](src/server/agent/language.ts) distinguish setting a total from a signed change. With two portions, “make it three” sets three and “three more” requests five. The server resolves an ordinal against fresh choices and checks the current cart line and revision before editing. Ambiguous references ask for clarification. A price tie cannot silently select a winner. A prior display read can help render the current turn. It cannot authorize a write.

The model receives the redacted request and compact state hints such as active option count, cart presence, clarification and pending phase. It proposes structured fields. The server selects tools, resolves IDs and checks availability, dietary constraints, allergens and integer paise. Proposal match, server correction and persisted outcome are separate measurements.

### Browser speech

The [voice session](src/components/ordering/use-voice-session.ts) starts recognition only after a gesture. A session counter invalidates stale callbacks. Cancel preserves the draft and Stop can complete an utterance. The [speech helpers](src/components/ordering/speech.ts) map errors, merge text into a 600-character draft and sanitize completed replies for playback. The existing Send path submits text. The server receives no microphone recording or voice-specific approval flag. The browser may rely on an external speech service.

### One admission decision across workers

```mermaid
sequenceDiagram
  participant W as API worker
  participant P as PostgreSQL
  participant S as Commerce service
  W->>P: Verified owner and request category
  P->>P: Transaction lock per category
  P->>P: Expire old rows and count owner plus total
  alt Capacity available
    P->>P: Record timestamp and optional stream ticket
    P-->>W: Admit
    W->>S: Validate business action and current state
  else Capacity exhausted
    P-->>W: Deny
    W-->>W: Return 429 before business writes
  end
```

[Route limits](src/server/limits.ts) depend on a shared rolling record of admissions. Two workers racing for the last slot cannot both reserve it under the same lane lock. A later failed business action can still consume capacity. Unavailable or malformed limiter responses fail closed. The category lock trades throughput for a consistent combined count. Test contention with real concurrency. Local embedded PostgreSQL serializes operations. [Policy and response details](docs/API-CONTRACT.md#request-limits) include the separate anonymous issuer and active stream caps.

### Bounding optional model usage

The [key selector](src/server/agent/gemini.ts) chooses one server credential before dispatch. A valid application flag and cap, the database singleton and both owner and combined limits must permit a paid call. The original session meter marks a request once before the network call. A timeout can consume capacity without producing usage metadata. Both key slots share one budget. Clearing the operator gate stops new reservations. A dispatched call may still finish. Monitor actual billing separately.

## Discovery and corrections

**Day 5 candidate.** [Discovery](src/server/agent/discovery.ts) keeps a selectable eligible dish aligned with each displayed restaurant. [Reference handling](src/server/agent/references.ts) distinguishes visible choices from current cart lines. A missing position or a description that conflicts with the selected dish blocks the requested edit. A new search can clear a per-item filter. A refinement preserves it and the order limit remains independent. A spending target by itself cannot authorize a particular quantity. See the [language tests](tests/unit/intent08l.test.ts) and [in-memory cart tests](tests/integration/reliability08l.test.ts).

**Party size after M6.** For supported dish searches, the planner separates group size from the menu query. The ordering service uses the group size to ask for portions after finding eligible options. Guest count never authorizes a cart edit. These changes have no new live score.

**Same-kitchen browsing.** When a request refers to the current kitchen, the planner uses the restaurant ID from the cart. Discovery retrieves its eligible menu, applying dietary, allergy and spending constraints. A request for other items excludes existing lines. A missing restaurant or no suitable match leads to clarification. A deliberate kitchen switch retains the clear-cart approval flow.

**Displayed positions.** A menu ordinal refers to the latest displayed choices. A cart ordinal refers to the displayed lines. The [ordering service](src/server/agent/ordering.ts) can restore their order after a database read sorts the items differently. It uses the saved ID sequence only for a matching revision and item set. The refreshed cart supplies quantities, prices and eligibility. A description that contradicts a position cannot authorize the edit.

The [language rules](src/server/agent/search-language.ts) separate meal timing and delivery location from literal dish names. The planner checks a named city against the saved profile. Mentioning a city cannot move an order there. An explicit alternative uses one eligible catalog search followed by local filtering. An ordinary meal preference affects ranking, while a meal-only request restricts matches. An empty dish list alone cannot establish that every kitchen is closed.

A price or speed refinement keeps the current subject and relevant limits. A quantity correction must resolve to an existing line and agree with any stated prior count. Conflicting ordinals require clarification. Neither a plausible model proposal nor a historical choice can bypass the revision and approval checks. [Synthetic regressions](tests/integration/discovery-context.test.ts) exercise these cases without provider calls.

## Returning customers and spending limits

The [verified Day 4 deployment](https://github.com/Nitesh1123/twiggy-genie/commit/254ac9d29de14369fba2f988f3c8570ec273edc6) includes history controls, meal-period suggestions and scoped budgets. Hosted acceptance used deterministic routing. The optional provider path described above was disabled.

The [personalization route](src/app/api/ordering/personalization/route.ts) accepts a browser session and checks its current thread. It rejects bearer requests. A preference update also requires an origin and a strict boolean. The account setting controls whether the app reads history. Pausing it preserves stored orders. [History](src/server/personalization/history.ts) uses the customer session, owner filter and RLS to read up to 20 delivered orders with delivery events. The panel shows at most three. A separate lookup supplies labels for past kitchens outside the current city using item IDs from validated history.

[Recommendations](src/server/personalization/context.ts) rank eligible dishes using Asia/Kolkata meal periods. [Review](src/server/personalization/review.ts) checks the current catalog before offering a past choice. A past price or selection grants no checkout authority. Normal cart validation, preview and confirmation still apply.

[Allowance](src/server/agent/spending.ts) takes the tightest applicable order cap and subtracts the cart total in paise, flooring the remainder at zero. An item ceiling filters individual dishes. A request to raise a limit needs an explicit scoped choice. The interface shows the saved profile budget alongside a narrower active limit.

## Streaming and recovery

The [workspace](src/app/order/workspace.tsx) reads newline-delimited JSON. Tool steps can arrive during execution. Reply text is chunked after persistence, so time to first text includes model and tool latency. A snapshot can include a business rejection. Validate it before counting success. If delivery fails after a write, reload the owner snapshot with GET and compare request IDs before offering another action. A lost response does not roll back commerce.

[Order events](src/app/api/orders/[orderId]/events/route.ts) authenticate and validate the ID before opening SSE. The server calls track_order up to five times at seven-second intervals and advertises a three-second reconnect. Terminal states stop tracking. One-way SSE keeps browser reconnection simple but still incurs polling and requires proxy buffering and timeout checks.

The hosted app separates process liveness at `GET /api/health` from [database readiness](src/app/api/ready/route.ts) at `GET /api/ready`. Readiness runs import readiness and a null-principal limiter check concurrently under one six-second deadline. Only the expected true and false responses yield 200. Errors and timeouts yield a generic 503. Neither probe tests login, SMTP, full ordering or a model.

In [hosted acceptance](README.md#hosted-verification-and-deployment), the browser reconnected seven times. Tracking reads advanced a simulated delivery from placement to delivery at 60-second intervals in database time. The browser observed the final event at 241 seconds. The remote MCP client tracked and cancelled a different order. Both interfaces rejected reads of the other owner's order. A separate manual check by the project owner confirmed external signup and login.

## Deployment and data isolation

The [same check](src/server/deployment.ts) runs at Next configuration and server initialization. It relies on Vercel system environment signals. A preview can render presentation without data credentials. Production needs a fresh build, the pinned evaluation URL, a matching public and server key pair, and the exact HTTPS origin. Key syntax alone cannot prove ownership. Verify the pair through an authorized read. The isolated [importer](scripts/eval-catalog.ts) refuses unknown targets, checks the mapped digest and rechecks emptiness under locks. The [runbook](docs/SUPABASE.md) explains how to compare existing migration payloads before trusting filename versions.

Serverless workers cannot rely on sticky sessions. The database owns leases and revisions. An abandoned stream ticket expires after 60 seconds. Stream start limits still count a closed connection. Check buffering, reconnection, request lifetimes and upstream protections on the actual public host. Rolling the application back leaves database and Auth state intact.

## Evaluation boundaries

**Candidate diagnostics.** The [provider adapter](src/server/agent/provider.ts) reports bounded validation details, including at most eight issue entries. The [chat service](src/server/agent/chat.ts) keeps the legacy route and adds an optional resolution. An unchanged proposal agrees with normalized arguments, an override changes them, and automatic fallback handles a permitted transient provider failure. The [scorer](scripts/score.ts) tracks external intervention only when recorded and distinguishes application faults from evaluation faults. A deliberate safety stop keeps the original observation. Neither agreement nor fallback proves task completion. [Diagnostic tests](tests/unit/diagnostics.test.ts) cover the failure boundaries.

[Offline scoring tests](tests/unit/score.test.ts) check the scorer. Mock responses exercise routing without measuring a model. The [synthetic experiments](README.md#evaluation-results) compared proposed fields and observed outcomes separately. Controls and repairs count as application turns. Report missing provider usage separately. [Official evaluation](scripts/evaluate.ts) validates private inputs offline by default. The CLI rejects live execution. The [isolated runner](tests/integration/eval-rehearsal.test.ts) checks source and input hashes, model identity, an offline checkpoint and explicit approval before live dispatch. Its [SQLite ledger](scripts/eval-run.ts) binds a run to its inputs and limits. Each attempt reserves a unique case and turn before the request and reconciles the response with recorded usage. A failed request can still consume an attempt. The [semantic check](scripts/eval-semantic.ts) recognizes a limited request grammar. It flags unexpected writes and routes ambiguous cases to review. Finishing a script or obtaining a successful HTTP response alone earns no completion credit. Keep expected answers in the scorer and inspect inconsistent cases before interpreting any aggregate.

[Independent pilot review](README.md#evaluation-results) distinguished proposal quality from unaided completion and application success with fallback. The second pilot used two local snapshots. Its later seven conversations produced one successful cart workflow and one correct safety refusal with fallback. Neither tested a completed checkout. Five failed, including an empty result where the frozen catalog contained eligible choices. The [M6 table](README.md#evaluation-results) covers local snapshots cb09a576 and c1179693. Of 40 single-turn attempts, 16 met strict criteria and 22 passed including safe declines. The scorer counts 18 overrides and one timeout recovery as fallback. The recovered answer still counts among four timeouts and one HTTP 503. Usage estimates total USD 0.00312725 with USD 0.010380 separately reserved for those five failures. The 36 view_cart and 37 search_restaurants calls left seven confirmation requirements and one additional high-value approval requirement untested.

**Hosted boundary, 25 December.** Day 4 (254ac9d) runs in Mumbai with Gemini disabled. The owner verified one external SMTP signup and login. Day 5 routing and provider timing apply locally. See [hosted checks](README.md#hosted-verification-and-deployment) for separate web and remote MCP evidence.
