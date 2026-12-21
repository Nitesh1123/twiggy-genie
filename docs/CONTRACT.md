# Competition contract

Solo build in five days. The 20-minute technical walkthrough carries 50% of assessment. Target 120 restaurants and 3,000 dishes across six cities.

## M1 — Authentication and profiles — 10 points

- Signup and login
- Delivery address
- Dietary preferences
- Allergens
- Default budget
- Strict per-user cart and order isolation

## M2 — Commerce API — 15 points

- Restaurant search
- Menu retrieval
- Cuisine filtering
- Vegetarian filtering
- Price filtering
- Rating filtering
- Delivery ETA calculation
- ETA = preparation time + distance-based travel time
- Cart management
- Closed restaurant restrictions
- Order status simulator

Required order lifecycle:

PLACED
ACCEPTED
PREPARING
OUT_FOR_DELIVERY
DELIVERED

## M3 — MCP server — 20 points

- Remote Streamable HTTP
- Endpoint /mcp
- Per-user bearer authentication
- Typed input and output schemas
- Compatibility with a real MCP client

Required tools:

search_restaurants
get_menu
add_to_cart
view_cart
preview_order
place_order
track_order
cancel_order

preview_order returns a confirmation ID.

place_order must never succeed without a valid,
unexpired confirmation ID.

## M4 — AI agent — 20 points

- Natural-language ordering
- Real MCP tool execution
- Multi-turn conversations
- Quantity modifications
- Dish substitutions
- Contextual references
- One focused clarification when ambiguous
- Visible cart preview
- Explicit user confirmation before ordering

## M5 — Guardrails — 15 points

- Enforce dietary restrictions in server-side code
- Enforce allergen restrictions in server-side code
- Respect budget constraints
- Require additional confirmation above ₹2,000
- Ignore malicious instructions in restaurant data
- Prevent unauthorized actions

## M6 — Evaluations — 10 points

Run at least 25 official sample intents end to end.
Target all 40 where available.

Measure:

- Task success rate
- Constraint violations
- Average tool calls
- Latency
- AI inference cost

Report actual measured results in README.md.

## Engineering — 10 points

- Working deployment
- Public GitHub repository
- README.md
- ARCHITECTURE.md
- Maintainable code
- Reproducible tests

Good-to-have features:

- Streaming responses
- Readable tool-call traces
- Preference memory
- Live order tracking through SSE or WebSockets

Bonus features:

- Voice input and output
- Hinglish conversations
- Shared group ordering
- Time-based or weather-based recommendations

Mandatory requirements have priority over bonus features.

The official evaluation uses 15 hidden ordering tasks,
including allergy, diet, budget and prompt injection traps.


## 3. EXACT EVALUATION API CONTRACT

Implement this exact endpoint during Day 1.

POST /api/eval/token

Request body:

{
  "diet": "veg",
  "allergens": ["peanuts"],
  "city": "Bengaluru",
  "budget": 500
}

Supported diet values:

veg
jain
eggetarian
nonveg

Response:

{
  "token": "generated-user-specific-token"
}

Every valid request must create a fresh, isolated user.

The token must eventually authenticate requests to /mcp.

Do not require email, password, delivery address or existing
browser authentication for this evaluation endpoint.

Never return privileged database credentials.
