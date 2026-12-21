# Twiggy Genie architecture

## Application · verified in development

```mermaid
flowchart LR
  Browser --> Pages[Next.js pages and server actions]
  Pages --> Auth[Supabase Auth]
  Pages -->|customer session| Profiles[Profiles under RLS]
  Client[External client] --> REST[Commerce HTTP]
  Client --> MCP[POST /mcp]
  REST --> Core[Shared commerce service]
  MCP --> Core
  Profiles --> PG[(PostgreSQL)]
  Core -->|service RPCs| PG
```

The browser currently previews samples. Next.js keeps request-bound server rendering and client form state in one project. This reduces duplicated routing but requires strict separation of server keys and browser code. TypeScript catches internal mismatches. Zod checks actual requests at runtime. Supabase supplies Auth and managed PostgreSQL at the cost of dependencies on its roles, cookies and RPC conventions.

## Data model · verified schema

```mermaid
erDiagram
  AUTH_USERS o|--o| APP_USERS : customer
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

Auth users live outside the 12 public tables. The [first three migrations](supabase/migrations/) establish the schema, import and ownership protections. Four later migrations extend the catalog, reads, cart and checkout. Composite references bind confirmations to the same owner and total. The placement transaction supplies the first line and history event. RLS protects ordinary clients. Privileged operations still need explicit owner checks because the service role can bypass RLS.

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

The [route](src/app/mcp/route.ts) is stateless. Every call authenticates again. [Tool adapters](src/server/mcp/tools.ts) reuse service checks, trading protocol overhead for consistent behavior across clients. REST also exposes update, removal and substitution. See the [operation map](docs/API-CONTRACT.md).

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

The [checkout migration](supabase/migrations/20261221170741_checkout.sql) makes placement atomic. A five-minute ticket and row locks add contention but prevent two clients consuming the same approval. Polling avoids a background job. No actual dispatch occurs.

## AI execution · planned

```mermaid
flowchart LR
  Turn[Authenticated turn] --> Context[Account-scoped context]
  Context --> Model[Gemini proposal]
  Model --> Validate[Validate arguments]
  Validate --> Client[MCP client]
  Client --> Service[Existing tools and policy]
  Service --> Output[Sanitized results]
  Output --> Turn
  Output --> Approval[Ask before placement]
```

Only [provider configuration](src/server/agent/gemini.ts) exists. Invalid configuration returns ai_unavailable. The proposed model must receive minimal structured data, never secrets or answer keys. Web-to-MCP identity delegation still needs design. Tool output must preserve confirmation requirements across turns. Chat, streaming, inference costs and evaluation quality remain unverified.
