import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkCloudDeployment } from './check-cloud-deployment';
import { prepareNetlifyRelease } from './prepare-netlify.mjs';

const valid = () => ({ ERP_SERVER_MODE: 'cloud', AUTH_SECRET: 'a'.repeat(48), ERP_SYNC_TOKEN: 'b'.repeat(48), ERP_CLOUD_USERNAME: 'owner',
  ERP_CLOUD_PASSWORD_HASH: `scrypt$32768$8$3$${Buffer.alloc(16, 1).toString('base64url')}$${Buffer.alloc(64, 2).toString('base64url')}`,
  ERP_SYNC_DATABASE_URL: 'postgresql://fixture:fixture@db.fixture.test/erp?sslmode=require' });

test('cloud deployment fails closed for missing credentials, wrong mode, shared secrets and non-TLS databases', () => {
  assert.deepEqual(checkCloudDeployment(valid()), []);
  assert.ok(checkCloudDeployment({}).length >= 5);
  assert.ok(checkCloudDeployment({ ...valid(), ERP_SERVER_MODE: 'laptop' }).some(error => error.includes('ERP_SERVER_MODE')));
  assert.ok(checkCloudDeployment({ ...valid(), ERP_SYNC_TOKEN: valid().AUTH_SECRET }).some(error => error.includes('different')));
  assert.ok(checkCloudDeployment({ ...valid(), ERP_SYNC_DATABASE_URL: 'postgresql://fixture:fixture@db.fixture.test/erp' }).some(error => error.includes('sslmode')));
  assert.ok(checkCloudDeployment({ ...valid(), ERP_CLOUD_PASSWORD_HASH: 'truncated-hash' }).some(error => error.includes('ERP_CLOUD_PASSWORD_HASH')));
});

test('deployment export includes required source and assets while excluding database, backups and secrets', async () => {
  const fixture = await mkdtemp(path.join(tmpdir(), 'erp-deploy-fixture-'));
  const files = ['package.json', 'package-lock.json', 'tsconfig.json', 'next.config.ts', 'prisma7.config.ts', 'netlify.toml', '.netlifyignore',
    'prisma/schema.prisma', 'scripts/build-service-worker.mjs', 'scripts/check-cloud-deployment.ts', 'render.yaml', '.gitignore', 'MONITORING.md',
    'src/app/page.tsx', 'public/erp-192.png', 'vendor/xlsx.tgz',
    'dev.db', 'dev.db-wal', '.env.local', '.erp-auth-secret', 'backups/snapshot.db', 'scratch/private.json',
    'src/generated/prisma/client.ts', 'src/lib/private.key', 'src/lib/unit.test.ts', 'public/sw.js', 'public/.env.production'];
  for (const filename of files) {
    await mkdir(path.dirname(path.join(fixture, filename)), { recursive: true });
    await writeFile(path.join(fixture, filename), filename);
  }
  const release = await prepareNetlifyRelease(fixture);
  const collect = async (directory: string, prefix = ''): Promise<string[]> => {
    const output: string[] = [];
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) output.push(...await collect(path.join(directory, entry.name), `${prefix}${entry.name}/`));
      else output.push(`${prefix}${entry.name}`);
    }
    return output.sort();
  };
  const exported = await collect(release.directory);
  assert.deepEqual(exported, files.slice(0, 16).sort());
  assert.deepEqual(release.files, exported);
  assert.ok(!release.directory.startsWith(fixture + path.sep), 'release must be outside the checkout');
  assert.equal(JSON.parse(await readFile(path.join(fixture, '.deployment/netlify-release.json'), 'utf8')).directory, release.directory);
});
