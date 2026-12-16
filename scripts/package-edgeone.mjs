import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { resolve, join } from 'node:path';

if (process.argv.length !== 4) throw new Error('Usage: node scripts/package-edgeone.mjs VALIDATED_ARTIFACT NEW_OUTPUT_DIRECTORY');
const [artifact, output] = process.argv.slice(2).map(value => resolve(value));
if (artifact === output) throw new Error('Output must differ from the validated artifact');
try { await access(output); throw new Error('Output directory must not exist'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const bytes = await readFile(join(artifact, 'index.json'));
if (!Array.isArray(JSON.parse(bytes).plugins)) throw new Error('Invalid validated catalog');
const expectedHash = createHash('sha256').update(bytes).digest('hex');
await mkdir(output, { recursive: true });
await cp(artifact, output, { recursive: true, filter: path => path.slice(artifact.length + 1) !== '_headers' });
const snapshotPath = `/_catalog/${expectedHash}.json`;
await mkdir(join(output, '_catalog'));
await writeFile(join(output, snapshotPath), bytes);
const cloudflareOrigin = 'https://dshopen.polang.workers.dev';
// Static copies of the statistics, as fresh as this release: the site reads them when the edge functions are suspended,
// and badges that name /stats.json keep working. A Worker outage leaves them out rather than failing the release.
const statistics = [];
for (const name of ['stats.json', 'likes.json']) {
  try {
    const response = await fetch(`${cloudflareOrigin}/${name}`, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.text();
    JSON.parse(body);
    await writeFile(join(output, name), body);
    statistics.push(name);
  } catch (error) { console.warn(`Leaving out ${name}: ${error.message}`); }
}
// Unknown paths under the function routes get the site's 404 page: crawlers report a bare text reply as a page without a title.
const notFoundPage = await readFile(join(artifact, '404.html'), 'utf8');
const release = { expectedHash, snapshotPath, cloudflareOrigin, githubIndex: 'https://polang233.github.io/dsh-plugin-index/index.json', notFoundPage };
const headers = [];
for (const line of (await readFile(join(artifact, '_headers'), 'utf8')).split(/\r?\n/)) {
  if (!line.trim() || line.trimStart().startsWith('#')) continue;
  if (line.startsWith('/')) headers.push({ source: line.trim(), headers: [] });
  else {
    const at = line.indexOf(':');
    if (at > 0 && headers.length) headers.at(-1).headers.push({ key: line.slice(0, at).trim(), value: line.slice(at + 1).trim() });
  }
}
headers.push({ source: '/index.json', headers: [{ key: 'Cache-Control', value: 'public, max-age=300' }, { key: 'Access-Control-Allow-Origin', value: '*' }] });
for (const name of statistics) headers.push({ source: `/${name}`, headers: [{ key: 'Cache-Control', value: 'public, max-age=300' }, { key: 'Access-Control-Allow-Origin', value: '*' }] });
await writeFile(join(output, 'edgeone.json'), JSON.stringify({ headers }, null, 2));
await mkdir(join(output, 'edge-functions'));
// Every edge-function run is billed for CPU time, so the catalog and other root files are static.
// A catch-all [[path]].js ran for nearly every request, static icons and pages included; a one-segment
// [file].js (the only route Makers sends /index.json to) piped the 1.2 MB catalog through the function on
// each read and used up the free plan's CPU quota in December 2026. Reads of this copy are not counted.
const ROUTES = ['api/[[default]].js', 'badge/[[default]].js'];
const releasePlugin = { name: 'release', setup(builder) {
  builder.onResolve({ filter: /\/release\.json$/ }, () => ({ path: 'release', namespace: 'release' }));
  builder.onLoad({ filter: /.*/, namespace: 'release' }, () => ({ contents: JSON.stringify(release), loader: 'json' }));
} };
for (const route of ROUTES) {
  await build({
    stdin: { contents: "export { onRequest } from './edgeone/handler.js';", resolveDir: process.cwd(), loader: 'js' },
    bundle: true, format: 'esm', platform: 'neutral', outfile: join(output, 'edge-functions', route), plugins: [releasePlugin],
  });
}
console.log(JSON.stringify({ output, expectedHash, bytes: bytes.length, statistics }));
