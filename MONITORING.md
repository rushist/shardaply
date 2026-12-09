# Free Render hosting and uptime checks

Use one **Render Free web service** for the Next.js app and **Neon Free** for shared PostgreSQL storage. Keep `dev.db`, the laptop signing key and backups on the office laptop. `render.yaml` configures the web service, generates distinct cloud/session secrets and prompts for the database connection and cloud owner account. It does not provision a paid database or a second web service.

Render needs an application source repository. Before pushing source, use the deployment export rules to exclude local databases, backups, private environment files and signing keys. Never publish the working folder wholesale. The cloud variables and first laptop upload are described in [OFFLINE-SYNC.md](OFFLINE-SYNC.md).

## UptimeRobot Free

After the Render service has a live HTTPS address:

1. Add an HTTP/website monitor in UptimeRobot on its Free plan.
2. Use `https://YOUR-APP.onrender.com/health` and a **5-minute interval**.
3. Expect HTTP **200**. The endpoint supports GET and HEAD, sends `Cache-Control: no-store` and never connects to the database or reads business records.
4. Monitor this one web service only. Do not deploy another free Render server just to send pings: all free services in the same workspace share the 750 monthly running hours.

An HTTP check gives Render inbound traffic before the 15-minute idle period. Continuous operation of one service takes 720 hours in a 30-day month or 744 in a 31-day month. Other services, bandwidth, deploy/build usage, provider restarts and failed monitor checks can still affect availability. Monitoring reduces idle sleep; it does not guarantee uninterrupted service.

Do not use `/api/sync`, a logged-in page, or a database query as the keep-alive target. That would spend database compute just to keep the web server awake. A successful `/health` check proves the web process is responsive; it does not prove cloud sync or the database is available. Verify actual sync separately after deployment, using its authenticated status and a laptop upload.

The local laptop and prepared phone retain their offline data and pending changes during cloud interruptions. Keep the laptop runner active while working so its normal automatic sync can run.

References: [Render free-service limits](https://render.com/docs/free), [UptimeRobot Free and commercial use](https://help.uptimerobot.com/en/articles/11604710-who-should-use-uptimerobot-s-free-plan).
