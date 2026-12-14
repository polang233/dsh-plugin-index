import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { countryReads, hourWindows, syncEdgeOneReads } from '../cloudflare/edgeone-reads.js';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-15T05:30:00Z');

function fixture(t) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../cloudflare/schema.sql', import.meta.url), 'utf8'));
  t.after(() => sqlite.close());
  const prepare = (sql, values = []) => ({ sql, values, bind(...args) { return prepare(sql, args); },
    async all() { return { results: sqlite.prepare(sql).all(...values).map(row => ({ ...row })) }; } });
  const DB = { prepare, async batch(statements) {
    sqlite.exec('BEGIN IMMEDIATE');
    try { for (const item of statements) sqlite.prepare(item.sql).run(...item.values); sqlite.exec('COMMIT'); }
    catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  } };
  return { sqlite, env: { DB, COUNTER_FROM_DAY: '2026-10-29', EDGEONE_SECRET_ID: 'id', EDGEONE_SECRET_KEY: 'key', EDGEONE_ZONE_ID: 'zone-x', EDGEONE_DOMAIN: 'dshopen.org' } };
}

// Answers each hourly query from a table of hour start -> { country: loads }.
function analytics(table) {
  const requests = [];
  const fetchImpl = async request => {
    const payload = JSON.parse(await request.text());
    requests.push({ payload, headers: Object.fromEntries(request.headers) });
    const counts = table[payload.StartTime] ?? {};
    return new Response(JSON.stringify({ Response: { RequestId: 'r', Data: [{ TypeKey: 'zone-x', DetailData: Object.entries(counts).map(([Key, Value]) => ({ Key, Value })) }] } }));
  };
  return { requests, fetchImpl };
}

const rows = (sqlite, sql, ...values) => sqlite.prepare(sql).all(...values).map(row => ({ ...row }));

test('only settled hours within the plan\'s 24-hour reach are queried', () => {
  const windows = hourWindows(NOW, 26).map(({ start, end }) => [new Date(start).toISOString(), new Date(end).toISOString()]);
  assert.equal(windows.length, 24);
  assert.deepEqual(windows.at(-1), ['2026-12-15T05:00:00.000Z', '2026-12-15T05:20:00.000Z']);
  assert.deepEqual(windows[0][0], '2026-12-14T06:00:00.000Z');
  assert.deepEqual(hourWindows(Date.parse('2026-12-15T05:05:00Z'), 1), []);
});

test('the query asks for successful index.json loads on the public domain, by country', async () => {
  const { requests, fetchImpl } = analytics({ '2026-12-15T04:00:00Z': { CN: 5, '': 1, Unknown: 2 } });
  const counts = await countryReads({ EDGEONE_SECRET_ID: 'id', EDGEONE_SECRET_KEY: 'key', EDGEONE_ZONE_ID: 'zone-x', EDGEONE_DOMAIN: 'dshopen.org' },
    Date.parse('2026-12-15T04:00:00Z'), Date.parse('2026-12-15T05:00:00Z'), fetchImpl, NOW);
  assert.deepEqual([...counts], [['CN', 5], ['XX', 3]]);
  const [{ payload, headers }] = requests;
  assert.equal(headers['x-tc-action'], 'DescribeTopL7AnalysisData');
  assert.match(headers.authorization, /^TC3-HMAC-SHA256 Credential=id\/2026-12-15\/teo\/tc3_request, SignedHeaders=content-type;host, Signature=[0-9a-f]{64}$/);
  assert.deepEqual(payload.ZoneIds, ['zone-x']);
  assert.equal(payload.MetricName, 'l7Flow_request_country');
  assert.deepEqual(payload.Filters, [
    { Key: 'domain', Operator: 'equals', Value: ['dshopen.org'] },
    { Key: 'url', Operator: 'equals', Value: ['/index.json'] },
    { Key: 'statusCode', Operator: 'equals', Value: ['200', '304'] },
  ]);
});

test('hourly loads add to the daily reports once, alongside the gateway\'s own counts', async t => {
  const { sqlite, env } = fixture(t);
  sqlite.prepare('INSERT INTO reads VALUES (?, ?, ?)').run('2026-12-15', 10, 4);
  sqlite.prepare('INSERT INTO countries VALUES (?, ?, ?, ?)').run('2026-12-15', 'CN', 10, 4);
  const table = { '2026-12-15T04:00:00Z': { CN: 7, US: 2 }, '2026-12-15T05:00:00Z': { CN: 1 } };
  await syncEdgeOneReads(env, { now: NOW, hours: 2, fetchImpl: analytics(table).fetchImpl });
  assert.deepEqual(rows(sqlite, 'SELECT reads, readers FROM reads WHERE day = ?', '2026-12-15'), [{ reads: 20, readers: 4 }]);
  // The partial hour fills in, and a rerun of a settled hour changes nothing.
  table['2026-12-15T05:00:00Z'] = { CN: 4, JP: 1 };
  await syncEdgeOneReads(env, { now: NOW + 20 * 60_000, hours: 2, fetchImpl: analytics(table).fetchImpl });
  await syncEdgeOneReads(env, { now: NOW + 20 * 60_000, hours: 2, fetchImpl: analytics(table).fetchImpl });
  assert.deepEqual(rows(sqlite, 'SELECT reads, readers FROM reads WHERE day = ?', '2026-12-15'), [{ reads: 24, readers: 4 }]);
  assert.deepEqual(rows(sqlite, 'SELECT country, reads, readers FROM countries WHERE day = ? ORDER BY country', '2026-12-15'), [
    { country: 'CN', reads: 21, readers: 4 }, { country: 'JP', reads: 1, readers: 0 }, { country: 'US', reads: 2, readers: 0 },
  ]);
});

test('hours on both sides of midnight update their own days', async t => {
  const { sqlite, env } = fixture(t);
  const table = { '2026-12-14T23:00:00Z': { CN: 3 }, '2026-12-15T00:00:00Z': { CN: 2 } };
  await syncEdgeOneReads(env, { now: Date.parse('2026-12-15T01:15:00Z'), hours: 3, fetchImpl: analytics(table).fetchImpl });
  assert.deepEqual(rows(sqlite, 'SELECT day, reads FROM reads ORDER BY day'), [{ day: '2026-12-14', reads: 3 }, { day: '2026-12-15', reads: 2 }]);
});

test('an API error writes nothing, and a missing key skips the copy', async t => {
  const { sqlite, env } = fixture(t);
  const failing = async () => new Response(JSON.stringify({ Response: { Error: { Code: 'UnauthorizedOperation.CamUnauthorized', Message: 'no' } } }));
  await assert.rejects(syncEdgeOneReads(env, { now: NOW, hours: 2, fetchImpl: failing }), /CamUnauthorized/);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM reads').get().count, 0);
  let called = false;
  assert.deepEqual(await syncEdgeOneReads({ ...env, EDGEONE_SECRET_KEY: undefined }, { now: NOW, fetchImpl: async () => { called = true; } }), { skipped: true });
  assert.equal(called, false);
});
