# Twiggy Genie architecture

## Application · verified in development

```mermaid
flowchart LR
  Browser --> Pages[Next.js pages and server actions]
  Pages --> Agent[Authenticated chat]
  Agent --> SDK[In-process MCP client and tools]
  SDK --> Core
  Agent --> Threads[Private threads and requests]
  Threads --> PG
  Pages --> Auth[Supabase Auth]
  Pages -->|customer session| Profiles[Profiles under RLS]
  Client[External client] --> REST[Commerce HTTP]
  Client --> MCP[POST /mcp]
  REST --> Core[Shared commerce service]
  MCP --> Core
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

Auth users live outside the 12 public tables. The [first three migrations](supabase/migrations/) establish the schema, import and ownership protections. Four commerce migrations extend the catalog, reads, cart and checkout. The [eighth migration](supabase/migrations/20261221174356_agent_sessions.sql) adds two RLS tables in twiggy_private with browser grants revoked. Composite references bind confirmations to the same owner and total. The placement transaction supplies the first line and history event. RLS protects ordinary clients. Privileged operations still need explicit owner checks because the service role can bypass RLS.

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

[runTurn](src/server/agent/chat.ts) checks typed controls and [local intent rules](src/server/agent/planner.ts) first. Cart questions and simple previews can bypass inference. With both gates open, a rolling daily meter limits attempts. [Gemini](src/server/agent/provider.ts) receives filtered context and proposes one structured action. A schema validates the result. A local override of intent, quantity, index or budget counts as fallback. A timeout or invalid response is surfaced as an error. The provider timeout is 10 seconds within a 35-second turn budget.

Treat user messages, model proposals and catalog strings as untrusted. Redaction is best effort. The model has no credentials for checkout. [References](src/server/agent/references.ts) map opaque choices to server records. Recommendations expire after five minutes. Cart reads precede discovery changes, so a budget question cannot accidentally rerun a stale search. Explicit heat filters require known values. A preference for new dishes cannot silently rewrite existing lines.

[connect](src/server/agent/mcp.ts) links an SDK client to a user-bound server via InMemoryTransport, avoiding a loopback HTTP hop. A turn allows up to eight tool invocations. The same tool definitions serve external clients. The shared service verifies safety and prices before writes, then SQL compares locked versions. The chat lease and the checkout transaction protect different operations.

## Streaming and recovery

The [workspace](src/app/order/workspace.tsx) reads newline-delimited JSON. Tool steps can arrive during execution. Reply text is chunked after persistence, so time to first text includes model and tool latency. A snapshot can include a business rejection. Validate it before counting success. If delivery fails after a write, reload the owner snapshot with GET and compare request IDs before offering another action. A lost response does not roll back commerce.

[Order events](src/app/api/orders/[orderId]/events/route.ts) authenticate and validate the ID before opening SSE. The server calls track_order up to five times at seven-second intervals and advertises a three-second reconnect. Terminal states stop tracking. One-way SSE keeps browser reconnection simple but still incurs polling and requires proxy buffering and timeout checks.

## Evaluation boundaries

[Offline scoring tests](tests/unit/score.test.ts) check the scorer. Mock responses exercise routing without measuring a model. The [historical pilot](README.md) compared proposed fields and observed outcomes separately. Controls and repairs count as application turns. Report missing provider usage separately. [Official evaluation](scripts/evaluate.ts) validates private inputs offline by default. Its live path needs separate approval. Keep expected answers in the scorer and inspect inconsistent cases before interpreting any aggregate.
