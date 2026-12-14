import { syncReadSnapshot } from './sync-read-snapshot.js';

// EdgeOne serves index.json as a static file, so no function sees its reads. Its own request analytics
// do: they count loads by country, but not distinct people. The free plan answers only for the last 24 hours,
// so hourly counts are copied here while they are still available and added to the daily reports.
const HOST = 'teo.intl.tencentcloudapi.com';
const VERSION = '2022-09-01';
const HOUR = 3_600_000;
// EdgeOne's analytics lag by about ten minutes; a window that ends later is still filling in.
const SETTLE = 10 * 60_000;
// Stay clear of the 24-hour edge of what the plan can query.
const REACH = 23 * HOUR + 30 * 60_000;
const KEEP_DAYS = 40;

const encoder = new TextEncoder();
const hex = buffer => [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, '0')).join('');
const sha256 = async text => hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
async function hmac(key, text) {
  const imported = await crypto.subtle.importKey('raw', typeof key === 'string' ? encoder.encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', imported, encoder.encode(text));
}

/** A Tencent Cloud API 3.0 request signed with TC3-HMAC-SHA256. */
export async function tencentRequest({ secretId, secretKey, action, payload, now = Date.now(), host = HOST, service = 'teo', version = VERSION }) {
  const body = JSON.stringify(payload);
  const timestamp = Math.floor(now / 1000);
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10);
  const type = 'application/json; charset=utf-8';
  const canonical = `POST\n/\n\ncontent-type:${type}\nhost:${host}\n\ncontent-type;host\n${await sha256(body)}`;
  const scope = `${date}/${service}/tc3_request`;
  const signing = await hmac(await hmac(await hmac('TC3' + secretKey, date), service), 'tc3_request');
  const signature = hex(await hmac(signing, `TC3-HMAC-SHA256\n${timestamp}\n${scope}\n${await sha256(canonical)}`));
  return new Request(`https://${host}/`, { method: 'POST', body, headers: {
    authorization: `TC3-HMAC-SHA256 Credential=${secretId}/${scope}, SignedHeaders=content-type;host, Signature=${signature}`,
    'content-type': type, 'x-tc-action': action, 'x-tc-timestamp': String(timestamp), 'x-tc-version': version,
  } });
}

/** Successful loads of index.json on the public domain between two instants, by country code (XX when unknown). */
export async function countryReads(env, start, end, fetchImpl = fetch, now = Date.now()) {
  const request = await tencentRequest({
    secretId: env.EDGEONE_SECRET_ID, secretKey: env.EDGEONE_SECRET_KEY, action: 'DescribeTopL7AnalysisData', now,
    payload: {
      ZoneIds: [env.EDGEONE_ZONE_ID], StartTime: new Date(start).toISOString().replace('.000Z', 'Z'), EndTime: new Date(end).toISOString().replace('.000Z', 'Z'),
      MetricName: 'l7Flow_request_country', Limit: 1000, Area: 'global',
      Filters: [
        { Key: 'domain', Operator: 'equals', Value: [env.EDGEONE_DOMAIN] },
        { Key: 'url', Operator: 'equals', Value: ['/index.json'] },
        { Key: 'statusCode', Operator: 'equals', Value: ['200', '304'] },
      ],
    },
  });
  const response = await fetchImpl(request);
  if (!response.ok) throw new Error(`EdgeOne analytics failed: HTTP ${response.status}`);
  const result = (await response.json())?.Response;
  if (result?.Error) throw new Error(`EdgeOne analytics failed: ${result.Error.Code}`);
  const counts = new Map();
  for (const row of result?.Data?.[0]?.DetailData ?? []) {
    const value = Number(row?.Value);
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid EdgeOne analytics value');
    const country = /^[A-Z]{2}$/.test(row?.Key ?? '') ? row.Key : 'XX';
    counts.set(country, (counts.get(country) ?? 0) + value);
  }
  return counts;
}

/** The hours to copy: `count` hours ending with the current one, each within the plan's reach. */
export function hourWindows(now, count) {
  const current = Math.floor(now / HOUR) * HOUR;
  const windows = [];
  for (let back = count - 1; back >= 0; back--) {
    const start = current - back * HOUR;
    const end = Math.min(start + HOUR, now - SETTLE);
    if (start >= now - REACH && end - start >= 60_000) windows.push({ start, end });
  }
  return windows;
}

/**
 * Copy hourly EdgeOne loads into D1 and add each touched day's new loads to the reports.
 * Rerunning an hour replaces its row; the reports only ever grow, through their own watermark.
 */
export async function syncEdgeOneReads(env, { now = Date.now(), hours = 2, fetchImpl = fetch } = {}) {
  if (!env.EDGEONE_SECRET_ID || !env.EDGEONE_SECRET_KEY || !env.EDGEONE_ZONE_ID || !env.EDGEONE_DOMAIN) return { skipped: true };
  const windows = hourWindows(now, hours);
  const statements = [env.DB.prepare(`CREATE TABLE IF NOT EXISTS edgeone_hours
    (hour TEXT NOT NULL, country TEXT NOT NULL, reads INTEGER NOT NULL, PRIMARY KEY (hour, country))`)];
  const days = new Set();
  for (const window of windows) {
    const hour = new Date(window.start).toISOString().slice(0, 13);
    const counts = await countryReads(env, window.start, window.end, fetchImpl, now);
    statements.push(env.DB.prepare('DELETE FROM edgeone_hours WHERE hour = ?').bind(hour));
    for (const [country, reads] of counts) statements.push(env.DB.prepare('INSERT INTO edgeone_hours VALUES (?, ?, ?)').bind(hour, country, reads));
    days.add(hour.slice(0, 10));
  }
  statements.push(env.DB.prepare('DELETE FROM edgeone_hours WHERE hour < ?').bind(new Date(now - KEEP_DAYS * 86_400_000).toISOString().slice(0, 13)));
  await env.DB.batch(statements);
  for (const day of [...days].sort()) {
    if (day < env.COUNTER_FROM_DAY) continue;
    const { results } = await env.DB.prepare('SELECT country, SUM(reads) AS reads FROM edgeone_hours WHERE hour >= ? AND hour < ? GROUP BY country ORDER BY country')
      .bind(`${day}T00`, `${day}T24`).all();
    const countries = results.map(row => ({ country: row.country, reads: row.reads, readers: 0 }));
    const reads = countries.reduce((sum, row) => sum + row.reads, 0);
    await syncReadSnapshot(env.DB, { day, reads, readers: 0, countries }, env.COUNTER_FROM_DAY, { watermarks: 'edgeone_sync' });
  }
  return { hours: windows.length, days: days.size };
}
