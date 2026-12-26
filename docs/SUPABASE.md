# Supabase setup and migration history

Use a dedicated project for development and a separate project for evaluation. Never point a deployment, preview or importer at a developer’s working database. The public checkout runs guest and fixture tests without either project.

## Fresh project

1. Create an empty authorized Supabase project. Enable the Data API and automatic RLS. Keep automatic Data API grants to new tables off. Use a new checkout with no existing project link or development settings. Confirm the organization, region and reference independently and check for existing tables, Auth users and migration history. If anything already exists, follow the reconciliation procedure below.
2. Review the [SQL files](../supabase/migrations/) in the following order. A new project needs all eleven. Use an authenticated Supabase CLI with a verified project target and preview the pending set before applying. The commands below use CLI 3.7.0 syntax. Use the official interactive login and secure credential prompts. Never pass database passwords in commands.

```sh
npx --yes supabase@3.7.0 login
npx --yes supabase@3.7.0 link --project-ref YOUR_VERIFIED_FRESH_PROJECT_REF
npx --yes supabase@3.7.0 migration list --remote
npx --yes supabase@3.7.0 db push --remote --dry-run
```

3. Stop if any command fails or the plan differs. Only for a confirmed fresh project with approval to write, run `npx --yes supabase@3.7.0 db push --remote`. Recheck the ledger after applying. Review the [migration workflow](https://supabase.com/docs/guides/deployment/database-migrations) if using a different CLI version.

| Local version  | Migration           | Effect                                                                                            |
| -------------- | ------------------- | ------------------------------------------------------------------------------------------------- |
| 20261221082540 | foundation          | 12 tables, signup trigger, RLS, grants and evaluation RPC                                         |
| 20261221082544 | catalog_import      | Transactional service-only upserts                                                                |
| 20261221082549 | day_one_ownership   | Timestamps, explicit grants, preview protection and missing Auth identity backfill                |
| 20261221170725 | official_catalog    | Availability, price band, spice, dish rating, normalized city index and service-only import       |
| 20261221170732 | commerce_read       | Snapshot, hours and cart/checkout fields                                                          |
| 20261221170737 | cart                | Version locking and atomic cart mutations                                                         |
| 20261221170741 | checkout            | Confirmation, placement, cancellation and tracking                                                |
| 20261221174356 | agent_sessions      | Private threads, requests, turn leases and inference metering                                     |
| 20261223104100 | deployment_guards   | Admission limits, stream tickets, inference gate, evaluator retirement and guarded catalog import |
| 20261225160000 | free_tier_ai_guards | Durable global 10 RPM, global 100/24h clamp and per-user 50/24h inference quotas                  |
| 20261226150000 | conversation_history | Owner-scoped chat history, title backfill and invalidation of pending chat approvals on switch |

Apply migration 11 once before rolling out the conversation UI. Schedule the thread alteration and title backfill for low traffic. Verify that a test customer can start, reopen and delete a chat while retaining their basket. Check that a previous preview cannot authorize checkout after switching. The importer readiness probe alone does not cover history.

Check all 12 public and five private tables for RLS. Review grants and policies, including service-only RPCs, browser-role denials and the private operator routines. Confirm the inference gate is disabled. Check the managed RLS helper separately. The guarded routes and importer require the ninth migration; Free Tier production AI activation requires the tenth. A database with eight migrations is incompatible with these routes.

## Existing database

**Do not assume that an unfamiliar timestamp indicates missing SQL.** The evaluation project received the nine reviewed SQL payloads through Supabase MCP. The service assigned new remote versions. Applying them again can duplicate objects or fail partway through the migration sequence.

- Export or inspect the existing migration ledger read-only. Record remote version, migration name, application order and the hash of the actual applied SQL. For local checksums use `Get-FileHash supabase/migrations/*.sql -Algorithm SHA256` in PowerShell or `sha256sum supabase/migrations/*.sql` on Linux. Compare identical encodings and line endings. Preserve the raw hashes. Some Windows checkouts change LF to CRLF. If bytes differ, compare the full SQL after normalizing only CRLF to LF and record both results. In this release all nine original payloads matched the acceptance hashes. The first three Git blobs use different line endings from the original applied files. All nine agree after that single normalization. Stop on any unexplained difference.
- Map each remote entry to a reviewed local file. If only names or timestamps are available, obtain the applied statements from the operator and independently inspect the schema and grants. A matching count alone is insufficient.
- If the payloads already match, preserve the existing history and verified mapping. Do not push, replay, reset or repair history just to align filenames. For any future migration, reconcile the mapping and review a recovery plan first. Apply only genuinely missing changes with explicit approval.

## Local application and catalog

Use Node 24. Copy [.env.example](../.env.example) to `.env.local` only when absent. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the same project as the server-only `SUPABASE_SECRET_KEY`. Keep Gemini keys absent and inference disabled. Restart the local server after changing settings.

The scripts deliberately pin their write targets. A new personal project is not an authorized seed destination by default. Use synthetic fixtures for independent testing. Authorized operators should follow [the importer procedure](IMPORT.md) and never bypass the pin. Keep the two environments’ credentials and identities separate.

## Authentication and testing

For local testing use `http://127.0.0.1:3000` as the Site URL and allow the exact `/auth/confirm` URL on that origin. For production use only the permanent trusted HTTPS origin and corresponding callback. Keep email verification enabled. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for external recipients and verify inbox delivery. Disable link rewriting. Follow the [template guide](https://supabase.com/docs/guides/auth/auth-email-templates) to set Confirm signup.

```html
<a href="{{ .SiteURL }}/auth/confirm#token_hash={{ .TokenHash }}"
  >Confirm your email</a
>
```

The confirmation page reads the fragment after a deliberate click and clears it from history. Test fresh, expired and already-used links. A provider-generated test link exercises the exchange without verifying email delivery.

`npm run test:live` and `npm run test:eval-token` create persistent identities. Use them only with an explicitly authorized test server and matching credentials after reviewing their targets. Ordinary public verification needs neither. Keep test credentials, generated links and responses out of reports.
