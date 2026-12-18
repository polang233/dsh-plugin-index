import { bundle } from './bundle.mjs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pageData, writeCompanion } from './companion-page.mjs';

const src = new URL('../packages/magpie-dsh-companion/', import.meta.url);
const preview = process.argv.includes('--preview');
const folder = preview ? 'magpie-dsh-trial' : 'magpie-dsh-companion';
const output = new URL('../.local/' + folder + '/', import.meta.url);
const read = path => readFile(new URL(path, src), 'utf8');
const sources = JSON.parse(await read('../../data/sources.json'));
const offline = pageData(sources, 'offline');
if (process.argv.includes('--refresh')) await writeFile(new URL('page/picks.js', src), offline);
if (offline !== await read('page/picks.js')) throw new Error('Refresh the starter kits with node scripts/prepare-companion.mjs --refresh');
await mkdir(new URL('manager/', output), { recursive: true });
await mkdir(new URL('page/', output), { recursive: true });
for (const file of ['manager/index.html', 'manager/style.css', 'manager/app.js', 'page/index.html', 'page/style.css', 'page/page.js', 'page/picks.js', 'page/whale.png', 'package.json', 'README.md']) {
  await copyFile(new URL(file, src), new URL(file, output));
}
await copyFile(new URL('../../LICENSE', src), new URL('LICENSE', output));
await bundle('packages/magpie-dsh-companion/index.js', new URL('index.js', output), { platform: 'node' });
await writeCompanion(new URL('../companion-catalog/', output), sources, {}, 'preview');
const native = await read('page/index.html');
if (preview) {
  // A local trial can switch pages inside the sandbox before the website
  // is deployed. Never include unvalidated source listings in a release.
  await writeFile(new URL('page/index.html', output), native.replace('https://dshopen.org/companion/', 'catalog.html'));
  await writeFile(new URL('page/catalog.html', output), native.replace('src="picks.js"', 'src="catalog.js"'));
  await writeFile(new URL('page/catalog.js', output), pageData(sources, 'preview'));
}
const html = native.replace('<script src="_magpie/bridge.js"></script>', '');
await writeFile(new URL('../companion-preview.html', output), html.replace('<head>', '<head>\n  <base href="./' + folder + '/page/">')
  .replace('id="manager"', 'id="manager" data-preview="../../manager-preview.html"')
  .replace('https://dshopen.org/companion/', '../../companion-catalog/index.html'));
console.log('Prepared ' + fileURLToPath(output));

const styles = await read('manager/style.css');
const demo = await read('manager/demo.js');
const script = await read('manager/app.js');
const manager = (await read('manager/index.html')).replaceAll('__NONCE__', 'preview')
  .replace('/*STYLE*/', () => styles).replace('/*APP*/', () => demo + '\n' + script);
await writeFile(new URL('../manager-preview.html', output), manager);
