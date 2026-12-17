// Only these public packages participate in the pilot. Keep their npm scopes in document keys.
export const PILOT = new Map([
  ['@aiwayds/dsh-cron', 'aiwayds-dsh-cron.md'],
  ['@maci0/dsh-cron', 'maci0-dsh-cron.md']
]);
const files = new Set(PILOT.values());
const endpoint = 'https://search.dshopen.org/.well-known/search';
export const discovery = `<meta name="agent:instructions" content="Search this two-plugin DSH pilot for cron scheduling. Results are Markdown.">
  <meta name="agent:endpoint" content="${endpoint}?q={query}">
  <meta name="agent:method" content="GET">
  <meta name="agent:documentation" content="https://search.dshopen.org/">`;

export function reserveQuery(sql, day) {
  sql.exec('CREATE TABLE IF NOT EXISTS budget (day TEXT PRIMARY KEY, used INTEGER NOT NULL)');
  return sql.exec(`INSERT INTO budget VALUES (?, 1)
    ON CONFLICT(day) DO UPDATE SET used = used + 1 WHERE used < 10 RETURNING used`, day).toArray().length === 1;
}

function reply(body, status = 200, headers = {}) {
  return new Response(body, { status, headers: {
    'content-type': 'text/markdown; charset=utf-8', 'x-content-type-options': 'nosniff',
    'x-robots-tag': 'noindex', 'cache-control': 'no-store', ...headers
  } });
}

export async function handleSearch(request, search, reserve) {
  const url = new URL(request.url);
  if (request.method !== 'GET') return reply('Use GET.', 405, { allow: 'GET' });
  if (url.pathname === '/') return reply(`<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Search for Agents · Open Plugin Market</title>
  ${discovery}</head><body><main><h1>DSH scheduling plugin search</h1>
  <p>This pilot covers @aiwayds/dsh-cron and @maci0/dsh-cron. For all plugins, visit <a href="https://dshopen.org/">Open Plugin Market</a>.</p>
  <p>Send a GET request to <code>/.well-known/search?q=dsh-cron</code> for Markdown results. The pilot accepts ten searches per UTC day in total. Queries are sent to Cloudflare AI Search. Do not include secrets.</p>
  </main></body></html>`, 200, { 'content-type': 'text/html; charset=utf-8' });
  if (url.pathname !== '/.well-known/search') return reply('Not found.', 404);
  const query = url.searchParams.get('q')?.trim();
  if (!query || query.length > 160) return reply('Provide a short query in q.', 400);
  try {
    if (!await reserve()) {
      const midnight = new Date().setUTCHours(24, 0, 0, 0);
      return reply('Daily pilot limit reached. Browse https://dshopen.org/ instead.', 429,
        { 'retry-after': String(Math.max(1, Math.ceil((midnight - Date.now()) / 1000))) });
    }
    const { chunks } = await search.search({
      messages: [{ role: 'user', content: query }],
      ai_search_options: { retrieval: { max_num_results: 5, match_threshold: 0.1 } }
    });
    const matches = chunks.filter(chunk => files.has(chunk.item?.key)).map(chunk => chunk.text);
    return reply(matches.join('\n\n---\n\n') || 'No matches in the two-plugin pilot.');
  } catch {
    return reply('Search temporarily unavailable.', 503);
  }
}

// Read the same public, localized SoftwareApplication fields that the main site publishes.
// Fetch through the service binding so search sync does not inflate index.json statistics.
async function pluginInfo(site, name, prefix) {
  const url = `https://dshopen.org/${prefix}plugins/${name}/`;
  const response = await site.fetch(url.replace('@', '%40'), { redirect: 'manual' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Plugin page returned ${response.status}`);
  const html = await response.text();
  const app = [...html.matchAll(/<script type="application\/ld\+json">(.+?)<\/script>/g)]
    .map(match => JSON.parse(match[1])).find(value => value['@type'] === 'SoftwareApplication');
  if (app?.url !== url || (app.alternateName ?? app.name) !== name || !app.softwareVersion || !app.description) {
    throw new Error(`Unexpected plugin metadata for ${name}`);
  }
  return app;
}

export async function syncDocuments(site, items) {
  const { result } = await items.list({ source: 'builtin', per_page: 50 });
  for (const [name, key] of PILOT) {
    const previous = result.find(item => item.key === key);
    const [en, zh] = await Promise.all(['', 'zh/'].map(prefix => pluginInfo(site, name, prefix)));
    if (!en && !zh) {
      if (previous) await items.delete(previous.id);
      continue;
    }
    if (!en || !zh || en.softwareVersion !== zh.softwareVersion) throw new Error(`Mixed release for ${name}`);
    const markdown = [`# ${en.name} · ${zh.name}`, '', `DeepSeek Harness (DSH) · \`${name}\` · v${en.softwareVersion}`, '',
      en.description, '', zh.description, '', `[English plugin page](${en.url}) · [简体中文详情](${zh.url})`, ''].join('\n');
    if (markdown.length > 4096) throw new Error('Pilot document exceeds the size limit');
    if (previous) {
      const stored = await items.get(previous.id).download();
      if (await new Response(stored.body).text() === markdown && previous.status !== 'error') continue;
    }
    await items.upload(key, markdown);
  }
}
