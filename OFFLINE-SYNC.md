# One laptop and one phone

The office laptop keeps the existing SQLite database (`dev.db`). The phone keeps its own copy in IndexedDB. PostgreSQL stores the shared records, changes, deletion markers, and retry receipts on the cloud server. Both devices save locally first. The laptop issues odd sales/challan numbers; the phone issues even numbers. Existing numbers stay unchanged. Converting a challan preserves its number, including when the other device performs the conversion.

See [Security setup and recovery](SECURITY-SETUP.md) after upgrading: sessions must be renewed, and the default administrator password is disabled. Cloud sessions now use the configured PostgreSQL database too.

## Connect the cloud

Deploy this same Next.js app to a Node.js host with HTTPS. Set the cloud variables from `.env.sync.example` **before building**:

- `ERP_SERVER_MODE=cloud`
- `ERP_SYNC_DATABASE_URL`: the permanent PostgreSQL connection string, with TLS as required by its provider.
- `ERP_SYNC_TOKEN`: a long random secret, shared only with the laptop server.
- `AUTH_SECRET`: a different random secret of at least 32 characters.
- `ERP_CLOUD_USERNAME`, `ERP_CLOUD_PASSWORD_HASH`, and optionally `ERP_CLOUD_NAME`.

Generate the password hash with `npx tsx scripts/hash-password.ts`. It reads the password from standard input (or `ERP_PASSWORD_TO_HASH`) and prints its scrypt hash. Keep the entire hash quoted when placing it in an environment file, since it contains dollar signs. Cloud sign-in uses this explicitly configured account. Local laptop users and their passwords are not uploaded.

Run `npm ci`, `npm run build`, and `npm start` on the host. The build generates the Prisma client and the service worker with the production assets. Cloud sync initializes its own PostgreSQL tables on first authenticated use; the database account needs permission to create them. Keep the laptop's Prisma datasource as SQLite. The cloud app accesses business records through the paired phone's local store and authenticated sync rather than a temporary cloud SQLite file.

## Connect the laptop first

1. Keep `dev.db` in the project directory and retain the existing local database settings. Download a complete backup before the first deployment.
2. Add `ERP_SERVER_MODE=laptop`, `ERP_SYNC_URL=https://YOUR-ERP-HOST/api/sync`, and the matching `ERP_SYNC_TOKEN` to the laptop's `.env.local`.
3. Run `npm run build`, then `npm run start:laptop`. Open the local ERP, sign in, and visit **Offline & automatic sync** using the cloud icon in the top bar. Press **Sync now** for the initial upload.

`start:laptop` runs the local app and retries sync every five minutes even without an open browser tab. Keep this process running while working. Saves also trigger a sync after a short delay when the app is open. The laptop continues to work when the internet is unavailable.

The first upload is an atomic snapshot of up to 5,000 business records and 8 MiB. Larger first imports show a recoverable error and require a larger import workflow before pairing the phone. Existing records stay on the laptop if cloud setup fails.

## Prepare the phone

1. Open the HTTPS cloud app on the single phone and sign in using the configured cloud account.
2. Choose **Prepare this phone**. Keep the page open until the workspace download and record download finish.
3. Add the app to the home screen. The same prepared browser can now open, edit, print/download, and save the core business records offline.

The phone downloads accepted cloud revisions after the laptop's first upload. It never treats unsent laptop edits as an accepted cloud baseline. The device identity and number parity are permanent for that browser. Do not prepare a second phone or reuse its local copy on another device. Replacing a device requires a controlled re-pairing and number recovery.

## Everyday sync and recovery

The app syncs at launch, on reconnect, after saves, and every five minutes while visible. The laptop runner also syncs in the background. The phone resumes sync when reopened; browsers do not guarantee background work after an app is closed. No requests are made by the browser's timer while it is hidden or disconnected. PostgreSQL connections close after a short idle period.

The top bar shows pending changes and conflicts. Registers refresh after pulled changes without resetting a bill/challan entry form. Offline settings show the last successful sync, a manual retry, conflict comparisons, and a phone backup download. Unsent edits and their retry IDs survive reloads. Signing out locks the local store without deleting pending work; sign in online again to unlock it.

New receipts have permanent IDs and dates. Concurrent additions to the same bill merge when the other invoice fields agree. Changes to existing receipts or competing bill edits require review. If combined receipts exceed a bill total, all receipts remain recorded and the app shows a warning for review. Deletions sync as tombstones so an old device cannot silently recreate a deleted record.

Local JSON backups include all business tables, sequence counters, pairing identity, revisions, pending operations, and conflicts. A paired restore requires cloud reconciliation before issuing new numbers. A full database snapshot includes local users too. Backups and sync are separate: retain periodic backups, and download a phone backup before replacing the phone or clearing browser storage. Browser storage deletion removes unsynced device-only work.

Cloud activation requires a real PostgreSQL URL, matching secrets, and an HTTPS deployment. Automated fixture tests exercise PostgreSQL SQL through PGlite, SQLite through temporary databases, IndexedDB, and service-worker request handling; they do not establish that a hosted database or an actual phone has been connected.
