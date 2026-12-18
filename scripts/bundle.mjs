import { build } from 'esbuild';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// The browser and standalone MCP files ship without node_modules. Preserve
// the license from every dependency actually included in each bundle.
export async function bundle(entry, output, options) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const { metafile, outputFiles } = await build({
    absWorkingDir: root, entryPoints: [entry], format: 'esm', bundle: true,
    write: false, metafile: true, ...options
  });
  const notices = new Map();
  for (const file of Object.keys(metafile.inputs)) {
    const match = file.match(/^(.*node_modules\/((?:@[^/]+\/)?[^/]+))\//);
    if (!match || notices.has(match[1])) continue;
    const license = await readFile(new URL('../' + match[1] + '/LICENSE', import.meta.url), 'utf8');
    notices.set(match[1], match[2] + '\n' + license);
  }
  const notice = [...notices.values()].join('\n').replaceAll('*/', '* /');
  await mkdir(new URL('.', output), { recursive: true });
  await writeFile(output, outputFiles[0].text + '\n/*!\n' + notice + '\n*/\n');
}

if (import.meta.main) {
  await bundle('scripts/finder-mcp.mjs', new URL('../.local/dsh-plugin-finder-mcp.mjs', import.meta.url),
    { platform: 'node', target: 'node24', banner: { js: '#!/usr/bin/env node' } });
  const pkg = new URL('../packages/dsh-plugin-finder-mcp/', import.meta.url);
  await copyFile(new URL('../.local/dsh-plugin-finder-mcp.mjs', import.meta.url), new URL('cli.mjs', pkg));
  await copyFile(new URL('../LICENSE', import.meta.url), new URL('LICENSE', pkg));
}
