const endpoint = 'https://search.dshopen.org/.well-known/search';
export const discovery = `<meta name="agent:instructions" content="Search DeepSeek Harness plugins by name or feature in English or Chinese. Results are Markdown with links to plugin pages.">
  <meta name="agent:endpoint" content="${endpoint}?q={query}">
  <meta name="agent:method" content="GET">
  <meta name="agent:documentation" content="https://search.dshopen.org/">`;

export function reserveQuery(sql, day) {
  return sql.exec(`INSERT INTO budget VALUES (?, 1)
    ON CONFLICT(day) DO UPDATE SET used = used + 1 WHERE used < 10 RETURNING used`, day).toArray().length === 1;
}

function reply(body, status = 200, headers = {}) {
  return new Response(body, { status, headers: {
    'content-type': 'text/markdown; charset=utf-8', 'x-content-type-options': 'nosniff',
    'x-robots-tag': 'noindex', 'cache-control': 'no-store', ...headers
  } });
}

export async function handleSearch(request, search, budget) {
  const url = new URL(request.url);
  if (request.method !== 'GET') return reply('Use GET.', 405, { allow: 'GET' });
  if (url.pathname === '/') return reply(`<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Search for Agents · Open Plugin Market</title>
  ${discovery}</head><body><main><h1>DeepSeek Harness plugin search</h1>
  <p>Search the English and Chinese plugin descriptions from <a href="https://dshopen.org/">Open Plugin Market</a>.</p>
  <p>Send a GET request to <code>/.well-known/search?q=dsh-cron</code> for Markdown results. This endpoint accepts ten searches per UTC day in total. Queries are sent to Cloudflare AI Search. Do not include secrets.</p>
  </main></body></html>`, 200, { 'content-type': 'text/html; charset=utf-8' });
  if (url.pathname !== '/.well-known/search') return reply('Not found.', 404);
  const query = url.searchParams.get('q')?.trim();
  if (!query || query.length > 160) return reply('Provide a short query in q.', 400);
  try {
    if (!await budget.reserve()) {
      const midnight = new Date().setUTCHours(24, 0, 0, 0);
      return reply('Daily search limit reached. Browse https://dshopen.org/ instead.', 429,
        { 'retry-after': String(Math.max(1, Math.ceil((midnight - Date.now()) / 1000))) });
    }
    const { chunks } = await search.search({
      messages: [{ role: 'user', content: query }],
      ai_search_options: { retrieval: { max_num_results: 5, match_threshold: 0.1 } }
    });
    const keys = chunks.map(chunk => chunk.item?.key).filter(Boolean).slice(0, 5);
    const matches = await budget.documents(keys);
    return reply(matches.join('\n\n---\n\n') || 'No matching plugins found.');
  } catch {
    return reply('Search temporarily unavailable.', 503);
  }
}
