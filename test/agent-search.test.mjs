import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handleSearch, PILOT, reserveQuery, syncDocuments } from '../cloudflare/search.js';

const request = (path, method = 'GET') => new Request('https://search.dshopen.org' + path, { method });
const route = '/.well-known/search';
test('one shared allowance bounds AI Search calls and rolls over at UTC midnight', async t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const sql = { exec(query, ...args) { const rows = db.prepare(query).all(...args); return { toArray: () => rows }; } };
  let count = 0;
  const search = { async search({ messages }) {
    assert.equal(messages[0].content, '定时调度');
    count++;
    return { chunks: [
      { item: { key: 'aiwayds-dsh-cron.md' }, text: '# Agent Cron' },
      { item: { key: 'other.md' }, text: 'unrelated document' }
    ] };
  } };
  const serve = req => handleSearch(req, search, () => reserveQuery(sql, '2026-12-18'));
  assert.match(await (await serve(request('/'))).text(), /agent:endpoint/);
  assert.equal((await serve(request('/sync'))).status, 404);
  assert.equal((await serve(request(route, 'POST'))).status, 405);
  assert.equal((await serve(request(route))).status, 400);
  assert.equal((await serve(request(route + '?q=' + 'a'.repeat(161)))).status, 400);
  const answers = await Promise.all(Array.from({ length: 11 }, () => serve(request(route + '?q=定时调度'))));
  assert.equal(count, 10);
  assert.equal(await answers[0].text(), '# Agent Cron');
  assert.match(answers[0].headers.get('content-type'), /text\/markdown/);
  assert.equal(answers[10].status, 429);
  assert.ok(Number(answers[10].headers.get('retry-after')) > 0);
  assert.ok(reserveQuery(sql, '2026-12-19'));
  assert.equal((await handleSearch(request(route + '?q=demo'), search, () => { throw Error(); })).status, 503);
  assert.equal(count, 10);
});

test('the pilot uploads changed bilingual records and keeps data on a partial failure', async () => {
  const docs = new Map();
  const writes = [];
  const items = {
    list: async () => ({ result: [...docs.keys()].map(key => ({ id: key, key })) }),
    get: id => ({ download: async () => new Response(docs.get(id)) }),
    upload: async (key, text) => { writes.push(key); docs.set(key, text); },
    delete: async id => docs.delete(id)
  };
  let version = '1.0.0', status = 200;
  const site = { fetch: async url => {
    const canonical = decodeURIComponent(url);
    const name = canonical.split('/plugins/')[1].slice(0, -1);
    assert.ok(PILOT.has(name));
    const zh = canonical.includes('/zh/');
    const first = name.startsWith('@aiwayds/');
    if (first && status !== 200) return new Response(null, { status });
    const data = { '@type': 'SoftwareApplication', name: 'Cron', alternateName: name,
      description: zh ? '定时' : 'Schedule', softwareVersion: first ? version : '1.0.0', url: canonical };
    return new Response(`<script type="application/ld+json">${JSON.stringify(data)}</script>`);
  } };
  await syncDocuments(site, items);
  assert.equal(writes.length, 2);
  assert.ok(docs.get('aiwayds-dsh-cron.md').includes('定时'));
  assert.ok(docs.get('maci0-dsh-cron.md').includes('https://dshopen.org/zh/plugins/@maci0/dsh-cron/'));
  await syncDocuments(site, items);
  assert.equal(writes.length, 2);
  version = '1.1.0';
  await syncDocuments(site, items);
  assert.deepEqual(writes.slice(2), ['aiwayds-dsh-cron.md']);
  status = 503;
  await assert.rejects(syncDocuments(site, items), /503/);
  assert.equal(docs.size, 2);
  status = 404;
  await syncDocuments(site, items);
  assert.deepEqual([...docs.keys()], ['maci0-dsh-cron.md']);
});

test('only pilot pages advertise the search endpoint and the real HTML round-trips', async t => {
  const { mkdtemp, readFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { pathToFileURL } = await import('node:url');
  const { join } = await import('node:path');
  const { writeSite } = await import('../scripts/site.mjs');
  const directory = await mkdtemp(join(tmpdir(), 'search-site-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const output = pathToFileURL(directory + '/');
  const plugins = [...PILOT.keys(), 'outside'].map(name => ({
    name, title: { en: 'Cron', zh: '定时' }, description: { en: 'Schedule tasks.', zh: '安排任务。' },
    versions: [{ version: '1.0.0', source: { type: 'npm' } }]
  }));
  await writeSite({ format: 1, plugins }, {}, {}, {}, {}, { output });
  const page = path => readFile(new URL(path + 'index.html', output), 'utf8');
  const site = { fetch: async url => {
    const html = await page(decodeURIComponent(new URL(url).pathname.slice(1)));
    assert.ok(html.includes('name="agent:endpoint" content="https://search.dshopen.org/.well-known/search?q={query}"'));
    return new Response(html);
  } };
  const indexed = new Map();
  await syncDocuments(site, { list: async () => ({ result: [] }), upload: async (key, md) => indexed.set(key, md) });
  assert.equal(indexed.size, 2);
  for (const path of ['', 'plugins/', 'zh/plugins/outside/', 'zh-tw/plugins/@maci0/dsh-cron/']) {
    assert.doesNotMatch(await page(path), /agent:endpoint/);
  }
});
