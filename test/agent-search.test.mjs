import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { handleSearch, reserveQuery } from '../cloudflare/search.js';
import { charge, drain, initSync, inventory, loadCatalog, MONTHLY_LIMIT, monthlyUploads, plan, reconcile, publishedCatalog, searchDocument } from '../cloudflare/search-sync.js';

const request = (path, method = 'GET') => new Request('https://search.dshopen.org' + path, { method });
const route = '/.well-known/search';
const plugin = (name, version = '1.0.0') => ({
  name, title: { en: 'Timer', zh: '定时' }, description: { en: 'Schedule tasks.', zh: '安排任务。' }, versions: [{ version }]
});
const catalog = plugins => ({ format: 1, plugins });

function database(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const sql = { exec(query, ...args) {
    const rows = db.prepare(query).all(...args);
    return { toArray: () => rows, one: () => { assert.equal(rows.length, 1); return rows[0]; } };
  } };
  initSync(sql);
  return { sql, transactionSync(fn) {
    db.exec('BEGIN');
    try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  } };
}

test('one shared allowance bounds calls across deployments and rolls over at UTC midnight', async t => {
  const { sql } = database(t);
  let count = 0;
  const search = { async search({ messages }) {
    assert.equal(messages[0].content, '定时调度');
    count++;
    return { chunks: [{ item: { key: 'dsh-timer.md' }, text: 'stale' }, { item: { key: 'other.md' } }] };
  } };
  // Simulate the earlier Worker spending one query before a redeploy.
  assert.ok(reserveQuery(sql, '2026-12-18'));
  const budget = { reserve: () => reserveQuery(sql, '2026-12-18'), documents: keys => keys.includes('dsh-timer.md') ? ['# Timer'] : [] };
  const serve = req => handleSearch(req, search, budget);
  assert.match(await (await serve(request('/'))).text(), /agent:endpoint/);
  assert.equal((await serve(request('/sync'))).status, 404);
  assert.equal((await serve(request(route, 'POST'))).status, 405);
  assert.equal((await serve(request(route))).status, 400);
  assert.equal((await serve(request(route + '?q=' + 'a'.repeat(161)))).status, 400);
  const answers = await Promise.all(Array.from({ length: 10 }, () => serve(request(route + '?q=定时调度'))));
  assert.equal(count, 9);
  assert.equal(await answers[0].text(), '# Timer');
  assert.match(answers[0].headers.get('content-type'), /text\/markdown/);
  assert.equal(answers[9].status, 429);
  assert.ok(Number(answers[9].headers.get('retry-after')) > 0);
  assert.ok(reserveQuery(sql, '2026-12-19'));
  assert.equal((await handleSearch(request(route + '?q=test'), search, { reserve() { throw Error(); } })).status, 503);
  assert.equal(count, 9);
});

function fixture(t) {
  const storage = database(t);
  const { sql } = storage;
  const docs = new Map();
  const writes = [];
  const items = {
    list: async ({ page = 1, per_page = 50, key: filter }) => ({
      result: [...docs.keys()].filter(key => !filter || key === filter).slice((page-1)*per_page, page*per_page).map(key => ({ id: key, key, status: 'completed', source_id: 'builtin' })),
      result_info: { page, per_page, total_count: docs.size }
    }),
    get: id => ({ download: async () => new Response(docs.get(id)) }),
    upload: async (key, text) => { writes.push(key); docs.set(key, text); return { key, id: key }; },
    delete: async id => docs.delete(id)
  };
  const prepare = async plugins => {
    const versionOnly = loadCatalog(storage, catalog(plugins));
    let page = 1;
    while (page) page = await inventory(sql, items, page);
    storage.transactionSync(() => plan(sql));
    return versionOnly;
  };
  const next = () => drain(sql, items, () => new Date('2026-12-18T01:00:00Z'));
  return { storage, sql, docs, items, prepare, next, writes };
}

test('pagination, initial adoption, change detection and removals are independent of display order and stars', async t => {
  const { docs, writes, prepare, next } = fixture(t);
  const plugins = Array.from({length: 410}, (_, i) => plugin('p'+i));
  const original = plugin('@aiwayds/dsh-cron');
  docs.set('aiwayds-dsh-cron.md', searchDocument(original).body);
  docs.set('unrelated.md', 'preserve');
  await prepare([...plugins,original]);
  await next();
  assert.equal(writes.length, 15);
  while (await next() === 'upload') {}
  assert.equal(writes.length, 410);
  plugins.reverse();
  plugins[0].description.en = '★ 933 │ Schedule tasks.';
  await prepare([...plugins,original]);
  assert.equal(await next(), 'complete');
  assert.equal(writes.length, 410);
  plugins.pop();
  docs.delete('dsh-p3.md');
  await prepare([...plugins,plugin(original.name,'1.1.0')]);
  assert.equal(await next(), 'complete');
  assert.equal(docs.has('dsh-p0.md'), false);
  assert.equal(docs.get('unrelated.md'), 'preserve');
  assert.deepEqual(writes.slice(410), ['dsh-p3.md']);
});

test('legacy files survive version churn without spending budget and results show the latest version', async t => {
  const { storage, sql, docs, writes, prepare, items, next } = fixture(t);
  const { key, body } = searchDocument(plugin('timer'));
  docs.set(key, body);
  sql.exec('INSERT INTO uploaded VALUES (?, ?, ?)', key, key, body);
  const latest = plugin('timer', '2.0.0-rc.1+build.5');
  assert.equal(await prepare([latest]), 1);
  assert.equal(reconcile(storage, { packages: 1 }), 'complete');
  assert.match(sql.exec('SELECT body FROM catalog').one().body, /v2\.0\.0-rc\.1\+build\.5/);
  assert.equal(docs.get(key), body);
  sql.exec('DELETE FROM uploaded');
  await prepare([latest]);
  assert.equal(await next(), 'complete');
  assert.equal(sql.exec('SELECT count(*) AS n FROM ingestion').one().n, 0);
  assert.deepEqual(writes, []);
  latest.description.en = 'Schedule tasks for v2.0.0.';
  await prepare([latest]);
  assert.equal(await next(), 'complete');
  assert.deepEqual(writes, [key]);
  assert.doesNotMatch(docs.get(key), /rc\.1/);
  assert.match(docs.get(key), /for v2\.0\.0/);
  latest.versions[0].version = '2.1.0';
  await prepare([latest]);
  assert.equal(reconcile(storage, { packages: 1 }), 'complete');
  docs.delete(key);
  await prepare([latest]);
  assert.equal(await next(), 'complete');
  assert.deepEqual(writes, [key, key]);
  assert.deepEqual(monthlyUploads(sql, '2026-12').map(r => [r.reason, r.attempts]), [['changed', 1], ['missing', 1]]);
  await inventory(sql, items, 1);
  assert.equal(reconcile(storage, { packages: 1 }), 'complete');
});

test('monthly charges survive retries, fail closed at the boundary, and roll over', async t => {
  const { sql, prepare, items, next, writes } = fixture(t);
  const p = plugin('@example/test');
  const units = searchDocument(p).units;
  await prepare([p]);
  sql.exec("INSERT INTO ingestion VALUES ('2026-12', ?)", MONTHLY_LIMIT - units);
  const upload = items.upload;
  items.upload = async () => { throw new Error('timeout'); };
  await assert.rejects(next(), /timeout/);
  assert.equal(sql.exec('SELECT used FROM ingestion').one().used, MONTHLY_LIMIT);
  items.upload = upload;
  assert.equal(await next(), 'limited');
  assert.equal(writes.length, 0);
  assert.equal(await drain(sql, items, () => new Date('2027-01-01T00:00:00Z')), 'complete');
  assert.equal(writes.length, 1);
  assert.equal(monthlyUploads(sql, '2026-12')[0].attempts, 1);
  assert.equal(monthlyUploads(sql, '2027-01')[0].reason, 'retry');
  assert.throws(() => charge(sql, '2027-01', -10));
});

test('a missing, partial or invalid catalog keeps the last good snapshot', async t => {
  const storage = database(t);
  const plugins = [plugin('@a/b'),plugin('a-b'),plugin('@a-b/c'),plugin('@a/b-c')];
  loadCatalog(storage, catalog(plugins));
  assert.throws(() => loadCatalog(storage, catalog([])));
  assert.throws(() => loadCatalog(storage, catalog([plugins[0]])));
  assert.throws(() => loadCatalog(storage, catalog([...plugins,plugins[0]])));
  assert.throws(() => loadCatalog(storage, catalog([...plugins,plugin('../oops')])));
  assert.equal(storage.sql.exec('SELECT count(*) AS n FROM catalog').one().n, 4);
  assert.throws(() => searchDocument({ ...plugin('big'), description: { en: 'a', zh: '大'.repeat(1000) } }));
});

test('lost acknowledgements are recovered by key before a retry, without a second upload', async t => {
  const { sql, docs, prepare, items, next } = fixture(t);
  const plugins = [plugin('example')];
  await prepare(plugins);
  const upload = items.upload;
  items.upload = async (...args) => { await upload(...args); throw Error('lost response'); };
  await assert.rejects(next(), /lost response/);
  const used = sql.exec('SELECT used FROM ingestion').one().used;
  assert.equal(await next(), 'complete');
  assert.equal(sql.exec('SELECT used FROM ingestion').one().used, used);
  assert.equal(docs.size, 1);
  await assert.rejects(inventory(sql, { list: async () => ({
    result: [], result_info: { total_count: 7, page: 1, per_page: 50 }
  }) }, 1), /Incomplete inventory/);
});

test('all site languages advertise search beyond the original pilot', async t => {
  const { mkdtemp, readFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { pathToFileURL } = await import('node:url');
  const { join } = await import('node:path');
  const { writeSite, LANGUAGES } = await import('../scripts/site.mjs');
  const directory = await mkdtemp(join(tmpdir(), 'search-site-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const output = pathToFileURL(directory + '/');
  await writeSite(catalog([plugin('outside')]), {}, {}, {}, {}, { output });
  for (const {dir, plugins} of Object.values(LANGUAGES)) {
    for (const path of ['', 'stats/', ...(plugins ? [] : ['plugins/', 'plugins/outside/'])]) {
      const html = await readFile(new URL(dir + path + 'index.html', output), 'utf8');
      assert.ok(html.includes('name="agent:endpoint" content="https://search.dshopen.org/.well-known/search?q={query}"'), dir + path);
      assert.doesNotMatch(html, /two-plugin DSH pilot/);
    }
  }
});

test('the Worker reads only the service catalog and rejects redirects before parsing', async () => {
  const site = { async fetch(url, options) {
    assert.equal(url, 'https://dshopen.polang.workers.dev/index.json');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers['user-agent'], 'dshopen-check');
    return new Response(null, { status: 302, headers: { location: 'https://example.com/' } });
  } };
  await assert.rejects(publishedCatalog(site), /HTTP 302/);
});

test('completion requires an indexed result and only failed records are retried', async t => {
  const { storage, sql, items, writes, prepare, next } = fixture(t);
  await prepare([plugin('a'), plugin('b')]);
  const state = { packages: 2 };
  assert.equal(await next(), 'complete');
  await inventory(sql, items, 1);
  sql.exec("UPDATE inventory SET status='running' WHERE key='dsh-a.md'");
  assert.equal(reconcile(storage, state), 'settling');
  assert.equal(state.indexed, 1);
  sql.exec("UPDATE inventory SET status='error' WHERE key='dsh-a.md'");
  assert.equal(reconcile(storage, state), 'upload');
  assert.equal(state.remaining, 1);
  assert.equal(await next(), 'complete');
  assert.deepEqual(writes, ['dsh-a.md','dsh-b.md','dsh-a.md']);
  const counts = monthlyUploads(sql, '2026-12');
  assert.deepEqual(counts.map(r => [r.reason, r.attempts]), [['indexError', 1], ['new', 2]]);
  assert.equal(counts.reduce((n, r) => n + r.units, 0), sql.exec('SELECT used FROM ingestion').one().used);
  state.checks = 3;
  assert.equal(reconcile(storage, state), 'failed');
  await inventory(sql, items, 1);
  assert.equal(reconcile(storage, state), 'complete');
  assert.equal(state.indexed, 2);
});
