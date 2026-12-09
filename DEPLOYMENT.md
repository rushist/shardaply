# Manual deployment: Netlify Free and Neon Free

The laptop and phone open the same HTTPS Netlify app. Each browser saves into IndexedDB and syncs through the cloud app into Neon PostgreSQL. The laptop uses odd sales/challan numbers and the phone uses even numbers. Existing records are imported once from the old SQLite database; daily use does not require localhost.

Netlify's Free plan allows commercial use within its monthly credit limit, with no automatic charges. Neon has a separate Free plan and its own compute/storage limits. These are usage-limited plans; do not select a paid upgrade or enable automatic spending during setup.

## 1. Use the connected Neon database

This checkout is linked to the existing [Neon project](https://console.neon.tech/app/projects/fragrant-salad-42483829/) `fragrant-salad-42483829` in organization `org-lucky-unit-12112013`, using its `production` branch. Both the pooled and direct connections have been verified with read-only transactions.

The private `.env` file contains `ERP_SYNC_DATABASE_URL` (pooled, for app traffic) and `ERP_SYNC_DATABASE_URL_UNPOOLED` (direct, reserved for PostgreSQL administration). A private Netlify import file containing these two settings is saved at `.deployment/neon-netlify.env`. The raw Neon variables are kept separately in `.env.neon`. These files are ignored by Git and excluded from the source export. Keep them private; the URLs include the database password.

The Neon URL belongs in `ERP_SYNC_DATABASE_URL`. The laptop's existing `DATABASE_URL` and Prisma SQLite datasource stay as they are. PostgreSQL sync tables are created automatically on first authenticated use; you do not need to convert the laptop schema or run Prisma migrations against Neon.

For a future credential refresh, explicitly target `.env.neon` with `neon env pull --project-id fragrant-salad-42483829 --branch production --file .env.neon --service postgres`, then update the two ERP sync settings and the Netlify environment. The CLI's default environment-file target can overwrite the laptop's SQLite `DATABASE_URL`.

## 2. Generate cloud sign-in and secrets

In PowerShell, open the original project:

```powershell
$erpProject = 'C:\Users\Rushabh Jain\Downloads\erp'
Set-Location -LiteralPath $erpProject
```

Generate two different random secrets. Save the resulting values privately for step 4:

```powershell
node -e "const c=require('node:crypto'); console.log('ERP_SYNC_TOKEN='+c.randomBytes(48).toString('base64url')); console.log('AUTH_SECRET='+c.randomBytes(48).toString('base64url'))"
```

Choose a cloud password of at least 12 characters. This PowerShell input is hidden; the command prints only the password hash:

```powershell
$secureCloudPassword = Read-Host 'Choose cloud password (12+ characters)' -AsSecureString
$env:ERP_PASSWORD_TO_HASH = ([pscredential]::new('owner', $secureCloudPassword)).GetNetworkCredential().Password
try { npx.cmd tsx scripts/hash-password.ts }
finally { Remove-Item Env:\ERP_PASSWORD_TO_HASH }
```

Copy the entire resulting `scrypt$...` hash for step 4. The cloud account is separate from the laptop's local account. The password you just chose is the password you will use on the phone.

## 3. Publish the source to GitHub and create a Netlify project

Netlify's remote build requires a connected Git repository. The application source belongs in [rushist/shardaply](https://github.com/rushist/shardaply), on branch `codex/netlify-deployment`. The repository is public by choice. The local database, backups, environment files, signing keys, data-bearing seed and local agent configuration are excluded. A pre-deployment database backup remains in the laptop's `backups/` folder.

Use the original Git checkout for future updates. The temporary source export from the earlier instructions is no longer the deployment working directory.

If the Netlify project already exists and has your environment variables, keep using it and continue to step 4. For a new Netlify project, run:

```powershell
Set-Location -LiteralPath $erpProject
npx.cmd --yes netlify-cli@latest login
npx.cmd --yes netlify-cli@latest sites:create
```

Complete Netlify sign-in, choose a Free account/team, and choose a unique project name. `sites:create` creates an empty project and links this checkout to it. Set the cloud environment variables before connecting GitHub in step 5.

## 4. Set the Netlify environment variables

Open the new project in the Netlify dashboard, then **Project configuration → Environment variables**. Add the following values before deploying. Use **all scopes**, including **Builds and Functions**, and **all deploy contexts** so the draft and production builds use the same cloud settings.

A complete private import file has been prepared at `.deployment/netlify.env`, including the cloud username `owner`, password hash, separate cloud secrets and Neon URLs. It has passed the app's cloud configuration check. Use this complete file for the import below.

| Variable | Value |
| --- | --- |
| `ERP_SERVER_MODE` | `cloud` |
| `ERP_SYNC_DATABASE_URL` | The pooled URL saved in `.deployment/netlify.env` |
| `ERP_SYNC_TOKEN` | A new random secret, at least 32 characters; shared with the laptop server only |
| `AUTH_SECRET` | A different new random secret, at least 32 characters |
| `ERP_CLOUD_USERNAME` | Your cloud sign-in username |
| `ERP_CLOUD_PASSWORD_HASH` | Your complete scrypt password hash |
| `ERP_CLOUD_NAME` | Your display name (optional) |

For `ERP_CLOUD_USERNAME`, choose a sign-in name such as `owner`. Paste the complete hash as the `ERP_CLOUD_PASSWORD_HASH` value, preserving every dollar sign, without surrounding quotes in the dashboard field. Keep all secrets in these private environment settings.

Select **Add a variable → Import from a .env file**, open `.deployment/netlify.env` locally and paste its complete contents into the form. Select **All scopes** and **All deploy contexts**. If existing keys conflict, choose **Update conflicts**, then **Import variables**. The optional direct URL is included for future administration; normal app traffic uses the pooled URL. Keep this file private. The laptop's `.env` and the raw `.env.neon` are separate configurations.

Under **Contains secret values**, select only the two database URLs, `ERP_SYNC_TOKEN`, `AUTH_SECRET` and `ERP_CLOUD_PASSWORD_HASH`. Leave `ERP_SERVER_MODE`, `ERP_CLOUD_USERNAME` and `ERP_CLOUD_NAME` unselected. In particular, `cloud` is an ordinary configuration value that also appears in source code; marking it secret makes Netlify's secret scanner reject the build. If a non-secret variable was already marked secret, delete and recreate that variable without the secret flag. Keep secret scanning enabled.

The existing `netlify.toml` already sets Node.js 22, the build command `npm run check:cloud && npm run build`, and publish directory `.next`. Netlify detects Next.js automatically.

## 5. Connect GitHub and verify the deployment

In the existing Netlify project, open **Project configuration → Developer settings → Continuous deployment → Repository → Link repository**. Choose GitHub, authorize access to `rushist/shardaply`, and select branch `codex/netlify-deployment`. The repository's `netlify.toml` supplies the build command and publish directory.

Connecting the repository enables Netlify builds from Git. Watch the first deployment in the project's **Deploys** page. Build on Netlify so its Linux environment installs the native database dependencies.

For subsequent CLI deploys from the original checkout, first link it to this same Netlify project if needed:

```powershell
Set-Location -LiteralPath $erpProject
npx.cmd --yes netlify-cli@latest link
```

Once the Netlify project has a connected Git repository, a remote draft build uses:

```powershell
npx.cmd --yes netlify-cli@latest deploy --remote
```

Remote deploys cannot be combined with `--context`. The **All deploy contexts** setting from step 4 makes the cloud variables available to both draft and production deploys.

Open the draft URL printed by the command. Check `/health` returns `{"status":"ok"}`, then open `/login` and sign in with the cloud username and password. Pair devices on the final production domain so the offline workspace stays on one stable origin.

When the draft works, publish:

```powershell
npx.cmd --yes netlify-cli@latest deploy --remote --prod
```

Save the final production address, for example `https://YOUR-SITE.netlify.app`. Open that same address on both devices rather than using a draft URL or localhost. Production publishes use Netlify credits; no always-on ping service is needed for this serverless deployment.

## 6. Import the existing records once

Keep `dev.db`, the signing key and backups in the original project. Finish saving local forms and stop the old localhost app before creating the final consistent SQLite snapshot. The one-time import uses this checkout's private PostgreSQL connection and leaves both browser device slots available. See [OFFLINE-SYNC.md](OFFLINE-SYNC.md) for the migration checks and backup requirements.

```powershell
Set-Location -LiteralPath $erpProject
npm.cmd run migrate:browser -- --snapshot backups/YOUR-SNAPSHOT.db
npm.cmd run migrate:browser -- --snapshot backups/YOUR-SNAPSHOT.db --apply
```

The cloud must be empty for this import. It commits all business records together, keeps the original numbers and excludes local login credentials. Stop using the old local app after the import. Both devices will use the cloud account and the same production website.

## 7. Prepare the laptop and phone

Open the production HTTPS address on the office laptop and sign in with the cloud account. Choose **Set up this laptop** and wait for its pages and records to download. Open the same address on the phone, sign in and choose **Set up this phone**. Each device keeps its own offline copy and automatically syncs when the app is open and online.

Use the browser's **Install app** or **Add to Home Screen** option on each device if desired. Keep using the same browser/profile and preserve its storage. See [OFFLINE-SYNC.md](OFFLINE-SYNC.md) for automatic sync, conflicts and recovery.

Official references: [Neon connection pooling](https://neon.com/docs/connect/connection-pooling), [Netlify project creation](https://cli.netlify.com/commands/sites/), [Netlify remote deployment](https://cli.netlify.com/commands/deploy/), [Netlify environment variables](https://docs.netlify.com/build/environment-variables/get-started/).
