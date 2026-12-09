import { loadEnvConfig } from '@next/env';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';

loadEnvConfig(process.cwd());
const migrated = path.resolve('.deployment/browser-workspace.json');
if (existsSync(migrated)) {
  const { url } = JSON.parse(readFileSync(migrated, 'utf8')) as { url: string };
  throw new Error(`This workspace now uses the shared website. Open ${url} on the laptop and choose Laptop. The old SQLite database is retained as a backup.`);
}
if (process.env.ERP_SERVER_MODE === 'cloud') throw new Error('Use npm start for the cloud server. This launcher is for the office laptop.');
const child = spawn(process.execPath, [path.resolve('node_modules/next/dist/bin/next'), 'start', ...process.argv.slice(2)], {
  stdio: 'inherit', windowsHide: true, env: process.env,
});
let stopping = false;
let timer: ReturnType<typeof setTimeout> | undefined;
async function tick() {
  try {
    const { syncLocalDatabase } = await import('../src/lib/localSync/client');
    if (process.env.ERP_SYNC_URL && process.env.ERP_SYNC_TOKEN) {
      const status = await syncLocalDatabase();
      if (status.error) console.warn('ERP sync: records remain saved locally; waiting for the next automatic retry.');
    }
  } catch { console.warn('ERP sync could not finish; records remain saved locally.'); }
  finally { if (!stopping) timer = setTimeout(() => void tick(), 300_000); }
}
function stop() { stopping = true; clearTimeout(timer); child.kill(); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
child.on('exit', code => { stopping = true; clearTimeout(timer); process.exit(code || 0); });
void tick();
