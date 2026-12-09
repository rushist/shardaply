# Security setup and recovery

## After upgrading this installation

The old sessions are deliberately invalidated. The laptop creates a unique `.erp-auth-secret` on startup if AUTH_SECRET is absent. Keep this file private and persistent; it is ignored by Git. Cloud servers require a separate random AUTH_SECRET of at least 32 characters.

Existing local account passwords are converted to salted scrypt hashes at server startup and before local sign-in. This preserves the exact password. Previous database copies and snapshots may still contain plaintext passwords; keep those copies private. The old automatic admin/admin123 recovery account is removed, and default administrator passwords are refused.

Choose your own local administrator password from the project directory:

```powershell
npm run auth:account -- admin reset
```

The command prompts for a hidden password and confirmation. Use at least 12 characters. It requires local access to the laptop's database; it is never exposed as a recovery API. For a brand-new database with no accounts, omit `--reset`. This does not change invoices, challans, receipts, or numbering. Existing operator passwords continue to work, except for the disabled default administrator passwords.

Cloud sign-in uses ERP_CLOUD_USERNAME and ERP_CLOUD_PASSWORD_HASH. Generate a new hash with `npx tsx scripts/hash-password.ts` using stdin or its existing environment input. Quote the complete hash in environment files. Keep AUTH_SECRET, ERP_CLOUD_PASSWORD_HASH and ERP_SYNC_TOKEN out of the browser and source control. PostgreSQL (ERP_SYNC_DATABASE_URL) is now required for cloud sessions as well as business sync; its account needs CREATE TABLE permission. Session records are separate from synced business tables.

## Sessions and offline work

Normal sessions last up to 12 hours. Remembered sessions last up to 30 days, with a seven-day inactivity limit. Logout revokes the server session; password changes and inactive/deleted accounts invalidate access. User-management and backup endpoints require the current Super Admin role, read from the database. Signed-in users can use the other business endpoints. Mutations reject cross-origin requests. The server-to-server sync token remains separate from browser sessions.

Laptop sign-in and sessions use SQLite and need no internet. A prepared phone retains its local offline records and pending work. An expired cloud session prevents uploads until the next successful online sign-in; it does not delete unsynced bills. Signing out locks the offline store and retains pending changes. Remote revocation cannot instantly lock a disconnected phone; use the device's own screen lock and sign out before sharing it.

## Spreadsheet dependency

SheetJS 0.20.3 is pinned to the official tarball under vendor/. The lockfile records its integrity. Do not replace it with the outdated npm-registry xlsx 0.18.5. The importer parses in a worker with a ten-second deadline and limits of 5 MB, 5,000 item rows, and 100 columns. Exports continue using the same library.

Next.js and its lint configuration are pinned to 16.5.1. Compatible transitive security updates are recorded in the lockfile. Prisma 7's configuration package pins a vulnerable Effect version, so its Effect dependency is explicitly overridden to the patched 3.22.1; Prisma generation and the application build must pass when changing that override.

## Verification

Run `npm run test:security`, `npm run test:offline`, `npx tsc --noEmit`, and `npm run build`. Tests use temporary SQLite databases, PGlite for PostgreSQL queries, and simulated IndexedDB/service workers. They do not log in to your real account or create real bills.
