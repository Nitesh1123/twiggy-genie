# HTTP and MCP contracts

`GET /api/health` returns HTTP 200 with `{"status":"ok"}` and no-store. This checks the process only.

`POST /api/eval/token` accepts JSON without cookies, email, password or address. Use the [competition example](CONTRACT.md#3-exact-evaluation-api-contract). Required keys are diet (veg, jain, eggetarian or nonveg), allergens (up to 32 nonblank strings), city (2–80 characters) and budget (positive INR, up to two decimals, maximum ₹10,000,000). Extra keys are rejected. The request limit is 16 KiB.

| HTTP | Body or error code                                        |
| ---- | --------------------------------------------------------- |
| 200  | `{"token":"<opaque bearer credential>"}`                  |
| 400  | invalid_json or invalid_profile with field names          |
| 413  | too_large                                                 |
| 429  | rate_limit                                                |
| 503  | provisioning_unavailable, including missing configuration |

Errors use `{"error":{"code":"invalid_profile","fields":["diet"]}}` with fields where applicable. Responses are private and no-store. Each success creates a new user. The token has a 24-hour lifetime and is accepted for `Authorization: Bearer …` requests to /mcp. See the tool map below.

`npm run test:eval-token` runs `npm run smoke:eval` with five valid requests and rejects an invalid diet, negative budget, injected role field and malformed JSON. With the server key present it also checks token digests, distinct subjects, account kinds and stored profiles. Set BASE_URL to an authorized test origin to change the target. The runner validates shape, uniqueness and cache headers without printing credentials. It leaves five isolated test identities on success.

## Request limits

The [ninth migration](../supabase/migrations/20261223104100_deployment_guards.sql) is required for shared admission limits, and the [tenth migration](../supabase/migrations/20261225160000_free_tier_ai_guards.sql) adds durable Free Tier inference quotas. A denied admission returns HTTP 429 with `{"error":{"code":"rate_limit"}}`, `Retry-After: 60` and private no-store caching. A retry hint cannot guarantee space in a rolling window. Do not automatically replay orders. Read current state after an uncertain response.

| Category                    | Per owner per minute |                  Combined per minute |
| --------------------------- | -------------------: | -----------------------------------: |
| Valid evaluator issuance    |         No owner yet | 120, also 1,000 per rolling 24 hours |
| Commerce reads and chat GET |                  120 |                                1,200 |
| Commerce writes             |                   60 |                                  600 |
| Remote MCP requests         |                  180 |                                1,800 |
| Chat POST                   |                   30 |                                  600 |
| Stream starts               |                   20 |                                  300 |

Chat also caps started turns at 20 per owner per minute. At most three active stream tickets per owner and 120 combined are allowed. Tickets release on close or expire at 60 seconds. Inference has its own disabled-by-default gate (`twiggy_private.inference_gate`) plus durable PostgreSQL ceilings of 10 global requests per rolling minute, 100 global requests per rolling 24 hours and 50 per-owner requests per rolling 24 hours. Authentication and application-level validation still apply. A request admitted before a later validation failure may use capacity.

## Typed commerce contract

Import `Input<K>`, `Output<K>`, `Failure` and Zod `inputs`/`outputs` from [commerce.ts](../src/lib/commerce.ts). Success returns the output directly (HTTP 200). Send same-origin Supabase session cookies with a saved profile, or a valid evaluation bearer in server clients. A supplied bearer always takes precedence. Never send user IDs. Write JSON with Content-Type application/json. Path fields replace the corresponding input keys. All money here is integer paise.

| Method and path                         | K          | Input beyond path                                         | Output  |
| --------------------------------------- | ---------- | --------------------------------------------------------- | ------- |
| GET /api/restaurants                    | search     | filters plus cuisine, minRating 0–5, openOnly             | Search  |
| GET /api/restaurants/:restaurantId/menu | menu       | filters                                                   | Menu    |
| GET /api/cart                           | view       | none                                                      | Cart    |
| POST /api/cart/items                    | add        | revision, itemId, quantity, optional constraints          | Cart    |
| PATCH /api/cart/items/:itemId           | update     | revision, quantity, optional constraints                  | Cart    |
| DELETE /api/cart/items/:itemId          | remove     | revision in JSON                                          | Cart    |
| POST /api/cart/substitute               | substitute | revision, itemId, replacementId, optional constraints     | Cart    |
| POST /api/orders/preview                | preview    | revision, optional constraints                            | Preview |
| POST /api/orders                        | place      | confirmationId, confirmed=true, extraApproved if required | Order   |
| GET /api/orders/:orderId                | track      | none                                                      | Order   |
| POST /api/orders/:orderId/cancel        | cancel     | {}                                                        | Order   |

Optional filters include q, eligibleOnly, maxPricePaise, destination (HTTP query latitude and longitude together), and constraints. Constraints are diet (jain, veg, eggetarian, nonveg), allergens (repeat query key), budgetPaise. They only tighten the profile. Added cart restrictions persist until empty. Preview restrictions apply to that checkout. Use lowercase true/false. City comes from profile. ETA sums prep and travel at 20 km/h using straight-line distance or a labeled 3 km fallback. Search shows quickest eligible matching dish where possible. Reasons include closed, outside_city, diet, allergen, unknown_safety, budget and price_changed. Descriptions are omitted.

Fetch cart first. Revision starts at zero and advances per successful edit or placement. Add increments, update sets 1–99, substitute transfers the entire line. One restaurant per cart. Example POST /api/cart/items body `{"revision":0,"itemId":"sample-rice","quantity":1}`. Display warnings and request a fresh preview after changes. Preview expires in five minutes. Obtain explicit confirmation and a separate affirmative approval for totals strictly above 200000 before placing. Never persist or log the credential. Order reads advance the simulator every minute. Cancellation is allowed while PLACED or ACCEPTED.

Failures use `{"error":{"code":"stale_cart"}}`. 400 invalid_input, 401 unauthorized, 403 forbidden, 404 not_found, 503 unavailable. Other domain rejections return 409. Handle profile_required, mixed_restaurants, quantity_limit, stale_cart, empty_cart, confirmation_invalid, confirmation_expired, confirmation_used, extra_approval_required, preview_changed, too_late and eligibility reasons. Refresh after conflicts. An inaccessible order returns not_found.

## Application MCP

`POST /mcp` uses the official TypeScript SDK with stateless Streamable HTTP and JSON responses. Send the evaluator token as Authorization Bearer on every request. An invalid or absent bearer receives 401, foreign Origin 403. GET and DELETE return 405. Do not forward browser cookies or Supabase keys. JSON object limit 64 KiB for MCP, 16 KiB for commerce writes.

| Tool               | Input and output schema key |
| ------------------ | --------------------------- |
| search_restaurants | search                      |
| get_menu           | menu                        |
| add_to_cart        | add                         |
| view_cart          | view                        |
| preview_order      | preview                     |
| place_order        | place                       |
| track_order        | track                       |
| cancel_order       | cancel                      |

Use the full typed inputs including IDs. Destination is an object with latitude and longitude. Success includes structuredContent and equivalent JSON text. Domain failures return isError with JSON error text. Schema and protocol errors follow SDK validation. Read the cart before editing. Never infer consent. The current bearer identifies an evaluator. Browser chat uses the signed-in principal and an in-process SDK transport.

Run `npm run test:mcp` to exercise a real local HTTP listener with SDK clients and isolated sample data. The HTTP tests substitute the Supabase network boundary with embedded PostgreSQL. No hosted credentials are required.

### Official v1 fields

Supply original text IDs directly in GET /api/restaurants/R001/menu, get_menu and cart operations (for example D0001). Results are scoped to the saved city. Restaurant summaries include priceBand and effective open. Menu items include rating, spiceLevel (1–5 or null for a zero in source), prepMinutes and structured kind, jain and allergens. The official vocabulary is dairy, gluten, soy, peanut, tree_nut, egg and shellfish. Profile aliases are normalized before comparison. Show ingredient limitations. Availability, budget and confirmation checks run on the server. [Import mapping and ETA](IMPORT.md) describe timing and unit rules.

Keep default profile budget in INR distinct from request budgetPaise. The stricter limit applies. When an intent omits a default, do not copy any expected total into the profile. The HTTP evaluation provisioning endpoint continues to require its documented explicit budget field.

## Chat and order events

The [chat types](../src/lib/chat.ts) define the exact actions and events. Supply a session cookie from the trusted web origin or an evaluator bearer. Never pass an owner ID.

- GET /api/chat/history lists the signed-in customer's chats. POST to the same endpoint with same-origin JSON and action new, open, delete or clear. Both methods require x-twiggy-thread with the active conversation ID. Open and delete take an id. Delete and clear require confirmed set to true. A stale thread returns 404. A busy write returns 409. Reload the snapshot after changes.
- GET /api/chat returns the owner's current snapshot. The web workspace sends x-twiggy-workspace as a freshness check. An account change returns 412 without a snapshot. Reload the page to obtain the current profile. The header never grants access. POST /api/chat takes a new UUID requestId and a message. Send conversationId and revision from the current snapshot on subsequent turns. Use the typed action union for controls. A choice uses the opaque id from the current clarification.
- Read application/x-ndjson one complete line at a time, preserving partial chunks. Render tool_step progress and text_delta. A terminal snapshot can carry a sibling rejection field, even on HTTP 200. An error carries code. Before streaming, check HTTP status and error.code. For interruptions reconcile via GET. Never blindly repeat a write.
- The UI's orderPreview.confirmationId is a nonce. Send approve with that nonce in the confirm phase. If extra approval is required, obtain a separate affirmative action and send extra with the new nonce. The database ticket stays on the server in this flow.
- GET /api/orders/{orderId}/events returns text/event-stream. Event order carries the Order JSON. Use one subscription per active order, stop on DELIVERED or CANCELLED and allow three-second reconnects. Never put bearer values in URLs.

### Tool input details

The [registration code](../src/server/mcp/tools.ts) and [Zod contracts](../src/lib/commerce.ts) define tools/list. search_restaurants accepts includeMenu. add_to_cart takes revision and itemId. Its optional operation defaults to add. Supply quantity for add or update, replacementId for substitute, or remove for a line deletion. Only a scoped remove may carry clearAll=true. The anchor item and current revision are required even then. The REST line DELETE does not clear an entire cart. Cart.remainingBudgetPaise can be absent. Treat missing funds information as unknown.
