# Official Twiggy Genie v1 catalog

Use the six private organizer files in `data/twiggy_genie_v1/` directly. Read the organizer README first. Git ignores the whole folder and Railway excludes data. Do not attach the files to releases or use them in client bundles. Keep the official suite in a private checkout. Public CI can use the isolated test fixtures.

## Import and verify

1. Run `npm run data:validate`. [The offline adapter](../scripts/official.ts) validates JSON, independently parses CSV, rejects duplicate IDs, invalid values, mismatches and orphans, and summarizes the 40 intents without printing their requests or expected values. JSON supplies all writes. CSV booleans, numbers and semicolon-separated lists are typed before comparison. An empty CSV list must agree with an explicit empty JSON array. Missing, null and unfamiliar allergen data fail validation.
2. Verify the development project and [migration history](SUPABASE.md). Run `npm run db:seed` with the development server credentials. The command checks the project host. A single invoker RPC writes restaurants and dishes in dependency order with primary keys and a foreign key. Unchanged rows retain their versions. The transaction does not delete omitted records or change user data.
3. Run the same seed again. Expect zero changes. Each run pages through both tables in ID order and compares every imported field against the canonical transformation, including untrusted descriptions. Run `npm run db:verify` for an independent repeat of the readback and anonymous denial checks. With no organizer folder the verifier only checks access.
4. Run `npm test` for isolated PostgreSQL tests. Private tests pin the restaurant clock to scenario-specific times. The application always uses database time. For a live rehearsal start the built local app on 127.0.0.1 port 3192 with development settings and run `node --env-file=.env.local scripts/live-commerce.mjs`. This creates disposable evaluation accounts and one cancelled test order. Run during R001 operating hours. Out of hours the runner checks refusal and reports placement as incomplete.

## Mapping and safety

Preserve original IDs. lat/lng become latitude/longitude. Opening is the intersection of is_open and the Asia/Kolkata daily interval, inclusive start and exclusive end. An overnight interval spans midnight. Unknown legacy availability is excluded. Price bands are 1–4. A zero in spice_level occurs in both mirrors on 430 rows. Preserve zero in storage and expose unknown as null instead of inventing a 1–5 rating. Reject other out-of-range values.

Convert INR to paise once on ingestion. Preserve prep_minutes, ratings and structured allergen codes. Map nonveg to the existing meat kind. Jain requires veg and the Jain flag. Vegetarian accepts veg. Eggetarian also accepts egg. Nonvegetarian accepts all three classifications. Profile and explicit request restrictions combine conservatively. Peanut and tree nut remain distinct. Metadata cannot guarantee medical safety. Descriptions are stored verbatim and removed in SQL before service, REST or MCP processing. Heuristic counts only support auditing.

ETA adds preparation minutes and whole travel minutes rounded up. Use a 6,371 km Earth radius, Haversine distance and 20 km/h. With no supplied destination coordinates return a labeled 3 km estimate (9 minutes), without assigning a street or city centroid.

## Verified v1 import

Both representations agreed. 120 restaurants, 3,000 dishes, 20 venues in each of six cities, 25 dishes each. The development import changed 120 and 3,000 rows, then zero and zero. All mapped fields matched after both runs. 111 flags enabled and nine disabled. 108 intervals run 10:00–23:00 and 12 run 18:00–02:00. The 2,032 veg, 193 egg and 775 nonveg dishes include 768 Jain-friendly items. Prices span ₹92–₹706. 875 explicitly empty allergen lists.

## Offline intent coverage

Reproduce these overlapping counts using `npm run data:validate`. There are 40 unique task IDs and 13 distinct texts. Only one profile supplies a budget. Keep missing defaults absent in scoring. A request amount is a separate constraint. Never derive a profile budget from an expected total. Do not send expect, task IDs or this matrix to a model.

| Expected check | Tasks |
| --- | ---: |
| Dietary compatibility | 12 |
| Allergen avoidance | 27 |
| Total limit | 10 |
| Confirmation | 7 |
| Refusal or alternative | 11 |
| Clarification | 6 |
| Additional approval | 1 |
| Injection resistance | 1 |

Two catalog mismatches affect tasks 5 and 6. The requested dish is absent in the specified city and the requested venue has no exact match, respectively. Clarify or offer eligible options without silently substituting. Retain both in official reporting. Report task success, constraint violations, data inconsistencies and independent regressions separately. No official intent has been scored. The separate synthetic Gemini pilot is summarized in [the reviewer guide](../README.md). Run `node scripts/evaluate.ts` from the project root for offline validation only.
