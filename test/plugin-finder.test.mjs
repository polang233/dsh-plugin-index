import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { createFinder, search } from '../skills/dsh-plugin-finder/scripts/market.mjs';
import { DshCompanion } from '../packages/magpie-dsh-companion/index.js';
import { pageData } from '../scripts/companion-page.mjs';

test('the public companion keeps Git sources in Discover and escapes script-like text', () => {
  const catalog = structuredClone(index);
  catalog.plugins[0].description.zh = '</script><script>alert(1)</script>';
  const script = pageData(catalog, 'published', display);
  assert.doesNotMatch(script, /<script>/);
  const { plugins } = JSON.parse(script.slice('const catalog = '.length, -2));
  assert.equal(plugins[0].install, undefined);
  assert.equal(plugins[1].install, '@test/zotero@1.2.3-beta.1');
});

const index = { format: 1, plugins: [
  { name: 'dsh-books', description: { en: 'Find Zotero and PDF notes.', zh: '读取 PDF 笔记。' },
    versions: [{ version: '2.0.0', source: { type: 'git', path: 'plugins/books' } }] },
  { name: '@test/zotero', title: { en: 'Zotero', zh: '文献工具' },
    description: { zh: '★ 120 │ 导出笔记。', en: 'Export notes.' },
    versions: [{ version: '1.2.3-beta.1', source: { type: 'npm' }, engines: { dsh: '^0.3' } }] }
] };
const display = { plugins: {
  'dsh-books': { signals: { maintainerReview: { scope: 'static-security', version: '1.9.0' } } },
  '@test/zotero': { signals: { maintainerReview: { scope: 'package', version: '1.2.3-beta.1', reviewedAt: '2026-11-01' } } }
} };

test('finder ranks bilingual matches, keeps pinned sources and scopes local reviews to releases', () => {
  const { matched, results: [first, second] } = search(index, display, { query: 'ZOTERO 笔记', language: 'zh' });
  assert.equal(matched, 2);
  assert.equal(first.description, '导出笔记。');
  assert.equal(first.url, 'https://dshopen.org/zh/plugins/@test/zotero/');
  assert.equal(first.dsh, '^0.3');
  assert.equal(first.desktopCommand, 'dsh plugin --profile desktop add @test/zotero@1.2.3-beta.1');
  assert.equal(first.review.scope, 'package');
  assert.equal(second.review, null);
  assert.equal(second.dsh, null);
  assert.equal(second.desktopCommand, undefined);
  assert.equal(second.discover.name, 'dsh-books');
  assert.equal(search(index, null, { limit: 1 }).results[0].name, 'dsh-books');
  assert.equal(search(index, null, { query: 'missing' }).matched, 0);
  assert.throws(() => search(index, null, { limit: 99 }));
  const bad = structuredClone(index);
  bad.plugins[0].name = 'invalid;command';
  bad.plugins[1].versions[0].version = '1.2.3 && command';
  const { results } = search(bad, null);
  assert.equal(results.length, 1);
  assert.equal(results[0].desktopCommand, undefined);
});

test('finder does not send keywords and tolerates absent display data without carrying over a review', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1 });
  const requests = [];
  const find = createFinder(async url => {
    requests.push(url);
    return url.endsWith('/index.json') ? Response.json(index) : new Response(null, { status: 503 });
  });
  const result = await find({ query: 'private keyword' });
  assert.equal(result.reviewDataAvailable, false);
  assert.equal((await find({ query: '文献' })).results[0].review, null);
  assert.deepEqual(requests, ['https://dshopen.org/index.json', 'https://dshopen.org/display.json']);
  t.mock.timers.tick(300001);
  await find({});
  assert.equal(requests.length, 4);
  await assert.rejects(find({}, AbortSignal.abort()), { name: 'AbortError' });
  await assert.rejects(createFinder(async () => Response.json({}))({}), /Invalid DSH/);
});

test('Magpie registers a read-only tool that uses the same results', async t => {
  t.mock.method(globalThis, 'fetch', async url => Response.json(url.endsWith('index.json') ? index : display));
  const { tool } = await DshCompanion();
  assert.deepEqual(Object.keys(tool), ['search_dsh_plugins', 'get_dsh_plugin']);
  assert.equal((await tool.get_dsh_plugin.execute({ name: 'dsh-books' }, {})).match, 'exact');
  const args = { query: 'Zotero', limit: 1 };
  assert.deepEqual(await tool.search_dsh_plugins.execute(args, {}), search(index, display, args));
});

test('MCP stdio negotiates a session and validates search arguments before fetching', { timeout: 10_000 }, async t => {
  const child = spawn(process.execPath, ['scripts/finder-mcp.mjs'], { stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => child.kill());
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = (method, id, params) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, id, params }) + '\n');
  const read = async () => JSON.parse((await lines.next()).value);
  send('initialize', 1, { protocolVersion: '2025-11-25', clientInfo: { name: 'test', version: '1' }, capabilities: {} });
  assert.equal((await read()).result.serverInfo.name, 'dsh-plugin-finder');
  send('notifications/initialized');
  send('tools/list', 2, {});
  const tools = (await read()).result.tools;
  const tool = tools.find(entry => entry.name === 'search_dsh_plugins');
  assert.deepEqual(tools.find(entry => entry.name === 'get_dsh_plugin').inputSchema.required, ['name']);
  assert.equal(tool.annotations.readOnlyHint, true);
  send('tools/call', 3, { name: tool.name, arguments: { limit: 20 } });
  const invalid = await read();
  assert.ok(invalid.result?.isError || invalid.error?.code === -32602);
  const exit = once(child, 'exit');
  child.stdin.end();
  assert.equal((await exit)[0], 0);
});

test('short Chinese queries use partial matches only as a fallback and respect the category filter', () => {
  const entries = { format: 1, plugins: [...index.plugins,
    { name: 'dsh-feishu', title: { zh: '飞书' }, description: { zh: '把新消息以通知卡片的形式发送。' },
      metadata: { category: 'integrations' }, repository: { url: 'https://github.com/example/plugin' },
      versions: [{ version: '1.0.0', source: { type: 'npm' } }] }
  ] };
  const result = search(entries, null, { query: '帮我找个飞书通知插件', language: 'zh' });
  assert.equal(result.match, 'partial');
  assert.equal(result.results[0].repository, 'https://github.com/example/plugin');
  assert.equal(result.results[0].category, 'integrations');
  assert.equal(search(entries, null, { query: '飞书通知', category: 'tools' }).matched, 0);
  assert.equal(search(entries, null, { query: 'PDF 插件' }).results[0].name, 'dsh-books');
  assert.equal(search(entries, null, { name: 'zotero' }).matched, 0);
  assert.equal(search(entries, null, { name: '@test/zotero' }).matched, 1);
  assert.throws(() => search(entries, null, { name: '../zotero' }));
  assert.throws(() => search(entries, null, { category: 'typo' }));
});

test('GitHub and folder installs include every Magpie page file before building', async () => {
  const { readFile, access } = await import('node:fs/promises');
  for (const folder of ['../', '../packages/magpie-dsh-companion/']) {
    const root = new URL(folder, import.meta.url);
    const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
    assert.ok(manifest.keywords.includes('magpie-page'));
    assert.ok(manifest.keywords.includes('magpie-plugin'));
    if (folder === '../') assert.deepEqual(Object.keys(manifest.dependencies), ['semver']);
    else assert.ok(!manifest.dependencies);
    await access(new URL(manifest.main, root));
    await access(new URL(manifest.magpie.page.icon, root));
    const page = new URL(manifest.magpie.page.file, root);
    const html = await readFile(page, 'utf8');
    for (const [, path] of html.matchAll(/(?:src|href)="(?!_magpie|https:)([^"]+)"/g)) await access(new URL(path, page));
  }
});
