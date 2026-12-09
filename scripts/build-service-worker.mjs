import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

async function assets(directory, prefix = '') {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    const found = await Promise.all(entries.map(async entry => entry.isDirectory()
      ? assets(path.join(directory, entry.name), `${prefix}${entry.name}/`)
      : /\.(?:js|css|woff2?|png|svg|webp)$/.test(entry.name) ? [`/_next/static/${prefix}${entry.name}`] : []));
    return found.flat().sort();
  } catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

const staticAssets = await assets('.next/static');
const result = await build({
  entryPoints: ['src/service-worker.ts'], bundle: true, write: false, platform: 'browser',
  target: ['chrome100', 'safari16'], minify: true, tsconfig: 'tsconfig.json',
  define: { __ERP_ASSETS__: JSON.stringify(staticAssets), __ERP_VERSION__: '"__CACHE_VERSION__"' },
});
const content = result.outputFiles[0].text;
const hash = createHash('sha256').update(content).digest('hex').slice(0, 16);
await writeFile('public/sw.js', content.replaceAll('__CACHE_VERSION__', hash));
// The worker is a generated artifact. Never substitute a CDN worker with a different data schema.
console.log(`Built ERP offline worker ${hash} (${staticAssets.length} production assets).`);
