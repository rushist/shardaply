# One website, one laptop and one phone

Open https://shardaply.netlify.app on both devices. Each browser keeps its own records and pending changes in IndexedDB, and downloads the pages and assets needed to work offline. Neon PostgreSQL retains the shared records, change history and retry receipts.

Choose **Laptop** on the office laptop and **Phone** on the phone during first setup. The laptop issues odd sales/challan numbers; the phone issues even numbers. Both document types share that device's sequence. Existing numbers stay unchanged, and converting a challan preserves its number on either device.

The normal workflow does not need localhost, a local Node.js server or the old SQLite sync helper.

## Cloud configuration

The Netlify server stays in `ERP_SERVER_MODE=cloud`. Set these privately before building:

- `ERP_SYNC_DATABASE_URL`: the pooled PostgreSQL URL with TLS.
- `AUTH_SECRET`: a random signing secret of at least 32 characters.
- `ERP_CLOUD_USERNAME`, `ERP_CLOUD_PASSWORD_HASH` and optionally `ERP_CLOUD_NAME`.
- `ERP_SYNC_TOKEN`: the private operator/legacy sync credential. This is never sent to either browser.

The cloud account is used on both devices. Laptop-only SQLite accounts and password hashes are not uploaded. Device sync uses the signed HttpOnly session cookie, including expiry and revocation checks.

## Move existing SQLite records once

Before cutover, finish saving any open local forms and stop the old localhost app. Keep `dev.db`, `.erp-auth-secret` and the backups directory. Create a consistent SQLite snapshot using `createDatabaseFileSnapshot`; ordinary file copying can omit committed WAL pages.

From the source checkout, validate the snapshot without writing cloud data:

```powershell
npm.cmd run migrate:browser -- --snapshot backups/YOUR-SNAPSHOT.db
```

Then import it:

```powershell
npm.cmd run migrate:browser -- --snapshot backups/YOUR-SNAPSHOT.db --apply
```

The import uses the private PostgreSQL connection already configured in this checkout. It imports only the business tables, keeps legacy document numbers and the allocation floor, and excludes local users and authentication sessions. The cloud must contain no records or paired devices. Validation failures roll back the entire import; an existing cloud workspace is never overwritten.

The import does not claim either device slot. After import, the cloud accepts browser sync only, and `start:laptop` explains that this workspace has moved to the website. The original SQLite file and its snapshot remain local for recovery. The private migration manifest is saved in `.deployment/browser-workspace.json`.

## Set up each device

1. Open the same HTTPS website and sign in with the cloud account.
2. On the office laptop, choose **Set up this laptop**. On the phone, choose **Set up this phone**.
3. Keep the page open until the workspace pages and records finish downloading. Setup refuses a role already claimed by a different browser.
4. Install the PWA or add it to the home screen if desired. Continue using the same browser/profile on each device.

Do not configure a second browser as the same device. The browser's identity and numbering role stay fixed. After a refresh or app update, the existing identity and unsent work remain in browser storage.

## Automatic sync

Changes save locally immediately. Sync runs shortly after saves, on app open, on reconnect and every five minutes while the app is visible. Use **Offline & automatic sync → Sync now** for a manual retry. If the app has been closed, reopen it online to finish syncing; browsers do not guarantee background execution after closing an app.

The status indicator shows offline mode, pending saves, conflicts and record warnings. Registers refresh after pulled changes without resetting an in-progress bill or challan form. Failed uploads retain the same operation IDs so retries cannot duplicate a saved bill or receipt.

New payments retain their IDs, amounts and dates. Concurrent receipt additions to the same unchanged invoice merge. Competing bill edits, changes to the same receipt or deletions require review. Overpayments received during sync remain visible for review instead of dropping receipts. Deletion tombstones stop an older device from recreating deleted records.

## Storage and recovery

Use **Download device backup** on either device before replacing it or clearing browser data. Browser storage contains unsent work; the cloud can only retain changes that have successfully synced. Preserve the old SQLite snapshots separately from the browser backups.

Signing out locks the local workspace without deleting pending saves. Sign in online again to unlock it. After replacing a device or losing its browser storage, recover its saved identity before pairing it again; the cloud permits only one laptop and one phone.

Automated tests exercise both browser roles, cached offline pages, numbering, dated payment merging, PostgreSQL transactions, retries and migration rollback. They use isolated IndexedDB and PostgreSQL fixtures. Physical-device offline behavior still depends on the device completing its initial download and retaining browser storage.
