import { copyFile, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const requiredFiles = ['package.json', 'package-lock.json', 'tsconfig.json', 'next.config.ts', 'prisma7.config.ts', 'netlify.toml', '.netlifyignore',
  'prisma/schema.prisma', 'scripts/build-service-worker.mjs', 'scripts/check-cloud-deployment.ts'];

export function excludedDeploymentFile(relative) {
  const parts = relative.replaceAll('\\', '/').split('/');
  const name = parts.at(-1);
  return parts.some(part => ['node_modules', '.git', '.next', '.netlify', '.deployment', 'backups', 'scratch', '.agents', '.claude', '.windsurf'].includes(part)) ||
    parts.some(part => /^\.env(?:\.|$)/i.test(part) || /secret/i.test(part)) ||
    /\.(?:db(?:-.*)?|sqlite3?(?:-.*)?|pem|key)$/i.test(name) || /\.test\.[cm]?[jt]sx?$/.test(name) ||
    relative.replaceAll('\\', '/').startsWith('src/generated/') || relative.replaceAll('\\', '/') === 'public/sw.js';
}

/** Allowlisted source export outside the Git checkout, with no business data or credentials. */
export async function prepareNetlifyRelease(source = process.cwd()) {
  const destination = await mkdtemp(path.join(tmpdir(), 'sharda-erp-netlify-'));
  const files = [];
  const copy = async relative => {
    if (excludedDeploymentFile(relative)) throw new Error(`A required deployment file was excluded: ${relative}`);
    const target = path.join(destination, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(path.join(source, relative), target);
    files.push(relative.replaceAll('\\', '/'));
  };
  for (const relative of requiredFiles) await copy(relative);
  // Keep the same sanitized source export usable for the Render Free deployment.
  for (const relative of ['.gitignore', 'render.yaml', 'MONITORING.md']) {
    try { await copy(relative); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const tree = async relative => {
    for (const entry of await readdir(path.join(source, relative), { withFileTypes: true })) {
      const next = path.join(relative, entry.name);
      if (excludedDeploymentFile(next)) continue;
      if (entry.isSymbolicLink()) throw new Error(`Deployment source must not contain symbolic links: ${next}`);
      if (entry.isDirectory()) await tree(next);
      else if (entry.isFile()) await copy(next);
    }
  };
  for (const directory of ['src', 'public', 'vendor']) await tree(directory);
  const manifest = { directory: destination, preparedAt: new Date().toISOString(), fileCount: files.length, files: files.sort() };
  await mkdir(path.join(source, '.deployment'), { recursive: true });
  await writeFile(path.join(source, '.deployment', 'netlify-release.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

async function main() {
  // Validate the package root before copying from it.
  await readFile(path.join(process.cwd(), 'netlify.toml'));
  const manifest = await prepareNetlifyRelease();
  console.log(`Prepared ${manifest.fileCount} source files at ${manifest.directory}`);
  console.log('Local database, backups, environment files, signing keys and development settings were excluded.');
  console.log('Release path is saved in .deployment/netlify-release.json. It includes the Render blueprint when available. Build on the host; do not upload this checkout directly.');
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('/prepare-netlify.mjs')) {
  void main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
