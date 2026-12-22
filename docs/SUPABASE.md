# Supabase runbook

## Verified development project

Supabase MCP matched the configured host to **twiggy-genie-dev**. Before setup, both the publishable and secret clients got PGRST205 on profiles. The management connection found zero public tables, no migration history, and zero auth users. The schema had never been applied. Issuing more permissions would not have created it.

The original three local files ran first in embedded PostgreSQL. The connected MCP migration tool lacks a dry-run option, and the local CLI was signed out. Apply-migration calls on the verified development project returned success. Local filenames now match Supabase's recorded versions.

| Recorded version | Migration | Effect |
| --- | --- | --- |
| 20261221082540 | foundation | 12 tables, signup trigger, RLS, grants and evaluation RPC |
| 20261221082544 | catalog_import | Transactional service-only upserts |
| 20261221082549 | day_one_ownership | Timestamps, explicit grants, preview protection and missing Auth identity backfill |
| 20261221170725 | official_catalog | Availability, price band, spice, dish rating, normalized city index and service-only import |
| 20261221170732 | commerce_read | Snapshot, hours and cart/checkout fields |
| 20261221170737 | cart | Version locking and atomic cart mutations |
| 20261221170741 | checkout | Confirmation, placement, cancellation and tracking |
| 20261221174356 | agent_sessions | Private threads, requests, turn leases and inference metering |

**Do not replay these migrations.** Catalog queries confirmed all 12 public tables have primary keys, RLS, created_at and updated_at. The secret client can read their metadata. An anonymous request to profiles now gets 401 with PostgreSQL code 42501. The tutorial list has been removed.

## Working locally

Use Node 24. For a new checkout, create .env.local from .env.example without overwriting any existing file. The [README](../README.md) lists the settings. Use the same project for every Supabase value. Restart Next when changing environment configuration.

For future CLI work, these PowerShell commands use the verified CLI 3.7.0 flags. MCP already handled this project's migrations. Local linking is optional. Sign in interactively, confirm the dashboard project name and link only to the matching reference. Keep credentials and login codes out of chat and command history.

```powershell
npx --yes supabase@3.7.0 login
$ref = node --env-file=.env.local -p "new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0]"
npx --yes supabase@3.7.0 link --project-ref $ref
npx --yes supabase@3.7.0 migration list --remote
npx --yes supabase@3.7.0 db push --remote --dry-run
```

For newly approved additive changes, inspect pending SQL before `npx --yes supabase@3.7.0 db push --remote`. Stop on any mismatch. No reset or history repair is part of setup. See [migration guidance](https://supabase.com/docs/guides/deployment/database-migrations).

## Authentication and testing

Run `npm run dev -- --hostname 127.0.0.1 --port 3000`. In a separate PowerShell window run `npm run db:verify`, `npm run test:live` and `npm run test:eval-token`. Use a dedicated test project. Each successful live run creates two new Auth accounts and five evaluation users across those commands. The scripts do not print credentials or delete rows.

The live test uses [provider-generated signup links](https://supabase.com/docs/reference/javascript/auth-admin-generatelink) with reserved addresses. It checks the returned redirect against the local origin, confirms one link via the SDK and the other via the app, and uses ordinary sessions to check profile ownership. The secret client only provisions links in this test. The generated redirect matched the local origin. Actual mailbox delivery and dashboard email template settings are unverified.

Before testing inbox delivery, set the appropriate Site URL and trusted redirect allowlist in Authentication → URL Configuration. For this local test use the origin above. Configure Confirm signup following [the template guide](https://supabase.com/docs/guides/auth/auth-email-templates).

```html
<a href="{{ .SiteURL }}/auth/confirm#token_hash={{ .TokenHash }}">Confirm your email</a>
```

The fragment stays out of HTTP access logs. Confirmation requires a click. Use only controlled real addresses for later inbox tests. Supabase [rejects example and test domains](https://supabase.com/docs/guides/auth/debugging/error-codes) in the public signup flow.
