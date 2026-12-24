import { stripStarPrefix } from '../scripts/descriptions.mjs';

// Billable ingestion is measured after parsing. Use UTF-8 bytes plus headroom per
// short, text-only document, leaving most of the account's 5M tokens unused.
export const MONTHLY_LIMIT = 2_000_000;
const MAX_BYTES = 2048;
const BATCH = 16;
const encoder = new TextEncoder();
const pilotKeys = new Map([
  ['@aiwayds/dsh-cron', 'aiwayds-dsh-cron.md'],
  ['@maci0/dsh-cron', 'maci0-dsh-cron.md']
]);

// The Worker renders the latest catalog version after retrieval. Only ignore
// the generated package header, including in legacy files and lost responses.
function indexText(body) {
  return body.replace(/^(#[^\n]*\n\nDeepSeek Harness \(DSH\) · `[^`\n]+`) · v[^\n]+\n\n/, '$1\n\n');
}

// Preserve both existing keys. The separator cannot appear in a package name.
export function searchDocument(plugin) {
  const { name, title, description, versions } = plugin;
  const version = versions?.[0]?.version;
  if (typeof name !== 'string' || !/^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/.test(name) ||
      !version || !description?.en || !description?.zh) throw new Error('Invalid search source');
  const key = pilotKeys.get(name) ?? 'dsh-' + name.replace('@', '').replace('/', '~') + '.md';
  const clean = text => stripStarPrefix(text).replace(/\s+/g, ' ').trim();
  const body = [`# ${title?.en || name} · ${title?.zh || title?.en || name}`, '',
    `DeepSeek Harness (DSH) · \`${name}\` · v${version}`, '',
    clean(description.en), '', clean(description.zh), '',
    `[English plugin page](https://dshopen.org/plugins/${name}/) · [简体中文详情](https://dshopen.org/zh/plugins/${name}/)`, ''].join('\n');
  const bytes = encoder.encode(body).length;
  if (key.length > 128 || bytes > MAX_BYTES) throw new Error(`Search document exceeds limits: ${name}`);
  return { key, body, units: encoder.encode(indexText(body)).length + 64 };
}

export function initSync(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS budget (day TEXT PRIMARY KEY, used INTEGER NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS ingestion (month TEXT PRIMARY KEY, used INTEGER NOT NULL)');
  sql.exec(`CREATE TABLE IF NOT EXISTS upload_counts (
    month TEXT, reason TEXT, attempts INTEGER, units INTEGER, PRIMARY KEY (month, reason)
  ) WITHOUT ROWID`);
  sql.exec('CREATE TABLE IF NOT EXISTS catalog (key TEXT PRIMARY KEY, body TEXT, units INTEGER) WITHOUT ROWID');
  sql.exec('CREATE TABLE IF NOT EXISTS uploaded (key TEXT PRIMARY KEY, id TEXT, body TEXT) WITHOUT ROWID');
  sql.exec('CREATE TABLE IF NOT EXISTS inventory (key TEXT PRIMARY KEY, id TEXT, status TEXT) WITHOUT ROWID');
  sql.exec('CREATE TABLE IF NOT EXISTS work (key TEXT PRIMARY KEY, action TEXT, id TEXT) WITHOUT ROWID');
}

export function monthlyUploads(sql, month) {
  return sql.exec('SELECT reason, attempts, units FROM upload_counts WHERE month=? ORDER BY reason', month).toArray();
}

export function charge(sql, month, units) {
  if (!Number.isSafeInteger(units) || units < 1 || units > MAX_BYTES + 64) throw new Error('Invalid ingestion charge');
  // Count attempts before I/O, including retries and responses lost in transit.
  return sql.exec(`INSERT INTO ingestion VALUES (?, ?)
    ON CONFLICT(month) DO UPDATE SET used = used + excluded.used
    WHERE used + excluded.used <= ? RETURNING used`, month, units, MONTHLY_LIMIT).toArray().length === 1;
}

export async function publishedCatalog(site) {
  // Workers accepts manual redirect handling. Do not follow a redirect to another data source.
  const response = await site.fetch('https://dshopen.polang.workers.dev/index.json', {
    redirect: 'manual', headers: { 'user-agent': 'dshopen-check' }
  });
  if (!response.ok) throw new Error(`Catalog unavailable (HTTP ${response.status})`);
  return response.json();
}

export function loadCatalog(storage, index) {
  if (index?.format !== 1 || !Array.isArray(index.plugins) || !index.plugins.length) throw new Error('Empty or invalid catalog');
  const sql = storage.sql;
  const oldCount = sql.exec('SELECT count(*) AS n FROM catalog').one().n;
  if (index.plugins.length < oldCount * 0.9) throw new Error('Unexpected catalog shrinkage');
  let versionOnly = 0;
  storage.transactionSync(() => {
    sql.exec('DELETE FROM catalog');
    for (const plugin of index.plugins) {
      const { key, body, units } = searchDocument(plugin);
      sql.exec('INSERT INTO catalog VALUES (?, ?, ?)', key, body, units);
    }
    // uploaded.body tracks the last catalog text known to have equivalent
    // indexed content. Preserve the ID so missing or failed files still heal.
    const changed = sql.exec(`SELECT c.key, c.body, u.body AS previous
      FROM catalog c JOIN uploaded u ON c.key=u.key WHERE c.body!=u.body`).toArray();
    for (const { key, body, previous } of changed) {
      if (indexText(previous) !== indexText(body)) continue;
      sql.exec('UPDATE uploaded SET body=? WHERE key=?', body, key);
      versionOnly++;
    }
    // A damaged snapshot must not cause a mass deletion, even after a rename.
    const removed = sql.exec('SELECT count(*) AS n FROM uploaded WHERE key NOT IN (SELECT key FROM catalog)').one().n;
    if (removed > Math.max(20, oldCount * 0.05)) throw new Error('Too many removals');
    sql.exec('DELETE FROM inventory');
    sql.exec('DELETE FROM work');
  });
  return versionOnly;
}

// Read a bounded number of pages per alarm. Finish the inventory before any
// mutations so uploads cannot shift the pagination cursor.
export async function inventory(sql, items, page) {
  for (let i = 0; i < 8; i++, page++) {
    const { result, result_info: info } = await items.list({ source: 'builtin', page, per_page: 50, sort_by: 'modified_at' });
    if (!Number.isSafeInteger(info?.total_count) || info.page !== page || !Array.isArray(result)) throw new Error('Invalid inventory');
    for (const item of result) {
      if (item.source_id !== 'builtin' || !item.key || !item.id) throw new Error('Unexpected item source');
      sql.exec('INSERT OR REPLACE INTO inventory VALUES (?, ?, ?)', item.key, item.id, item.status);
    }
    if (page * info.per_page >= info.total_count) {
      if (sql.exec('SELECT count(*) AS n FROM inventory').one().n !== info.total_count) throw new Error('Incomplete inventory');
      return 0;
    }
    if (!result.length) throw new Error('Empty inventory page');
  }
  return page;
}

export function plan(sql) {
  // Only remove files we previously uploaded and still own by remote ID.
  sql.exec(`INSERT INTO work SELECT u.key, 'remove', u.id FROM uploaded u
    JOIN inventory i ON i.key=u.key AND i.id=u.id WHERE u.key NOT IN (SELECT key FROM catalog)`);
  sql.exec(`DELETE FROM uploaded WHERE key NOT IN (SELECT key FROM catalog) AND key NOT IN (SELECT key FROM work)`);
  sql.exec(`INSERT INTO work SELECT c.key,
    CASE WHEN i.id IS NOT NULL AND (u.id IS NULL OR u.id!=i.id) AND i.status!='error'
      THEN 'compare' ELSE 'upload' END, i.id
    FROM catalog c LEFT JOIN inventory i ON i.key=c.key LEFT JOIN uploaded u ON u.key=c.key
    WHERE i.id IS NULL OR u.id IS NULL OR i.id!=u.id OR u.body!=c.body OR i.status='error'`);
}

async function apply(sql, items, row, now) {
  const { key, action, id, body, units } = row;
  if (action === 'remove') {
    await items.delete(id);
    sql.exec('DELETE FROM uploaded WHERE key=?', key);
  } else {
    const text = indexText(body);
    let remoteId = id;
    let same = false;
    if (action === 'recover') {
      // The previous attempt may have reached Cloudflare before the response was lost.
      const { result } = await items.list({ source: 'builtin', key });
      remoteId = result.find(item => item.key === key && item.status !== 'error')?.id;
    }
    if (action === 'compare' || (action === 'recover' && remoteId)) {
      // Adopt unchanged pilot files, or recover an upload interrupted before the local acknowledgement.
      const stored = await items.get(remoteId).download();
      same = indexText(await new Response(stored.body).text()) === text;
    }
    if (!same) {
      const month = now().toISOString().slice(0, 7);
      if (!charge(sql, month, units)) return 'limited';
      const reason = action === 'recover' ? 'retry' : row.status === 'error' ? 'indexError'
        : id ? 'changed' : row.previousId ? 'missing' : 'new';
      sql.exec(`INSERT INTO upload_counts VALUES (?, ?, 1, ?)
        ON CONFLICT(month, reason) DO UPDATE SET attempts=attempts+1, units=units+excluded.units`, month, reason, units);
      sql.exec("UPDATE work SET action='recover' WHERE key=?", key);
      const uploaded = await items.upload(key, text);
      if (uploaded.key !== key || !uploaded.id) throw new Error('Unacknowledged upload');
      remoteId = uploaded.id;
    }
    sql.exec('INSERT OR REPLACE INTO uploaded VALUES (?, ?, ?)', key, remoteId, body);
  }
  sql.exec('DELETE FROM work WHERE key=?', key);
  return 'done';
}

export async function drain(sql, items, now = () => new Date()) {
  const rows = sql.exec(`SELECT w.*, c.body, c.units, i.status, u.id AS previousId FROM work w
    LEFT JOIN catalog c ON c.key=w.key LEFT JOIN inventory i ON i.key=w.key LEFT JOIN uploaded u ON u.key=w.key
    ORDER BY w.action='remove' DESC, w.action='compare' DESC, w.key LIMIT ?`, BATCH).toArray();
  for (let i = 0; i < rows.length; i += 4) {
    const batch = await Promise.allSettled(rows.slice(i, i + 4).map(row => apply(sql, items, row, now)));
    const failed = batch.find(r => r.status === 'rejected');
    if (failed) throw failed.reason;
    if (batch.some(r => r.value === 'limited')) return 'limited';
  }
  return rows.length === BATCH ? 'upload' : 'complete';
}

// Upload acknowledgements can precede indexing failures by several minutes.
// Verify against Cloudflare and bound the number of additional passes per run.
export function reconcile(storage, state) {
  const { sql } = storage;
  storage.transactionSync(() => {
    sql.exec('DELETE FROM work');
    plan(sql);
  });
  state.remaining = sql.exec('SELECT count(*) AS n FROM work').one().n;
  state.indexed = sql.exec(`SELECT count(*) AS n FROM catalog c
    JOIN uploaded u ON u.key=c.key AND u.body=c.body
    JOIN inventory i ON i.key=c.key AND i.id=u.id AND i.status='completed'`).one().n;
  if (!state.remaining && state.indexed === state.packages) return 'complete';
  if ((state.checks ?? 0) >= 3) return 'failed';
  return state.remaining ? 'upload' : 'settling';
}
