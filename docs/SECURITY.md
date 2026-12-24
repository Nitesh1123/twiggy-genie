# Security boundaries

- Follow [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/nextjs). Proxy refreshes cookies, propagates cache headers and prevents shared caching. Protected pages and actions independently verify claims. The email link uses a URL fragment and explicit exchange to keep its token out of request URLs. Keep analytics and request-body logging off these routes.
- The server derives ownership from the authenticated subject. Anonymous clients have no ordinary application row access. Authenticated clients can edit their own profile and read their own commerce rows. [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) and application validation are complementary. The [secret key](https://supabase.com/docs/guides/api/api-keys) bypasses RLS. Limit its use to server-side evaluation, commerce, chat RPCs and authorized operator tasks.
- Eval credentials use 32 random bytes from [Node crypto](https://nodejs.org/api/crypto.html#cryptorandombytessize-callback). Only the SHA-256 digest is stored. Lookups check expiry and revocation. Never record response bodies, Authorization, cookies, email link contents or addresses in traces. Do not cache auth pages at a CDN.
- Guest address and dietary information are sensitive. Save only on explicit submission to sessionStorage. Reset clears the draft. Shared devices and restored tabs can retain drafts. Do not store any auth token there.
- Untrusted descriptions never enter eligibility logic. The import heuristic is an audit signal only. Tools must project typed fields, keep prose separate from instructions, and never forward scoring labels. Missing, ambiguous or unsupported allergen information blocks matches when exclusions apply. Ingredient declarations cannot establish medical safety.
- PostgreSQL enforces [shared admission limits](API-CONTRACT.md#request-limits). Add upstream abuse controls before public use, especially for malformed or unauthenticated traffic. Keep evaluator issuance cookie-free. Review redirects, RLS, revoked tokens, role grants and dependency updates.

## Public registration and reviewer access

Verify the exact production Site URL and its `/auth/confirm` redirect against the [Auth setup](SUPABASE.md). Supabase’s [default mail service](https://supabase.com/docs/guides/auth/auth-smtp) restricts recipients to project team addresses. For public email signup, verify custom SMTP, the sender domain, delivery limits and confirmation links with rewriting disabled. Test an external inbox, an expired link and a replay before advertising signup.

Keep reviewer credentials out of the repository, issue trackers and screenshots. Arrange private delivery separately and retire temporary access after review. A preconfirmed login tests the application session only. Evaluator tokens authenticate API calls and cannot substitute for web login.

## Evaluator lifecycle

Expiry and revocation block access. Data retirement is a separate, privileged operation. Revoke only a verified evaluator’s credential by its internal identity. Confirm the affected row and denied bearer access without logging token material.

The private `retire_evaluators` routine defaults to a preview count. It considers evaluator-only identities without an Auth user, created over 48 hours ago and expired or revoked over 48 hours ago. It excludes recent requests within 24 hours and locks at most 100 candidates, skipping locked rows. Approved execution recomputes eligibility and removes dependent simulated orders and related records. Reconcile before and after. The function is unavailable to ordinary API roles including the service role. No automatic destructive job is configured.

## Checkout and conversation boundaries

Private threads and request records have RLS enabled and no browser grants. The owner comes from a validated principal. The server limits active turns and meters optional inference. Keep the model disabled during ordinary tests. Redaction is best effort. Never send sensitive information to the assistant.

A preview must bind principal, cart ID, revision, total and short expiry. Require explicit user confirmation and a separate approval above 200,000 paise. In one transaction lock cart and confirmation in consistent order, verify owner, revision, expiry and unused state, recalculate prices, open status, diet, allergens and budget, then conditionally consume once. Only a successful consume may insert the order, lines and first event. Roll back everything on failure. Reject concurrent losers and replay. Test both simultaneous submissions and no-side-effect denials. The schema provides supporting constraints. The development database uses the checkout RPC and service-only permissions. Only the backend may supply validated snapshots. See docs/IMPORT.md for test scope.

## Development verification

- Supabase metadata confirmed primary keys, RLS and timestamps on all 12 public relations. Only profiles allow ordinary writes. Profile user_id is verified against auth.uid(). Cart, line item, order and history reads follow the parent owner. Tables without user policies intentionally default to denial.
- Two authenticated clients could read their own profiles. Cross-user selects and updates affected zero rows, and an ownership rewrite was denied. Both clients were denied direct access to evaluator data, identities, application users and confirmations. API role tests used ordinary sessions. Only test registration, import and credential inspection require elevated test access.
- Provider advisories before and after the migrations reported the same two warnings on the pre-existing public.rls_auto_enable() helper. Review the [anonymous execute](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) and [authenticated execute](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) guidance with the owner before changing the built-in helper. No new warning-level findings were returned.
- Keep both Gemini key slots and the Supabase secret server-only. Run `npm run check:secrets` after building. It scans candidate source files and client assets for configured values and common credential formats without printing matches. Review diffs and generated assets independently for formats outside this scan.
