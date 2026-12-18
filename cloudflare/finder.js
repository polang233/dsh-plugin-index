import { createMcpHandler } from '@modelcontextprotocol/server';
import { finderServer } from '../scripts/finder-server.mjs';
import { search } from '../skills/dsh-plugin-finder/scripts/market.mjs';

const servers = new WeakMap();
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/') return Response.redirect('https://dshopen.org/#agents', 302);
    if (url.pathname !== '/mcp') return new Response('Not found', {status:404});
    const origin = request.headers.get('origin');
    if (origin && !['https://dshopen.org', 'https://mcp.dshopen.org'].includes(origin)) return new Response(null, { status: 403 });
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    if (Number(request.headers.get('content-length')) > 65536) return new Response(null, {status:413});
    let server = servers.get(env.SITE);
    if (!server) {
      // Keep only resolved public data in memory. Worker request signals
      // and response streams cannot be reused across requests.
      let cache;
      async function read(file) {
        const response = await env.SITE.fetch('https://dshopen.polang.workers.dev/' + file, {
          redirect: 'manual', headers: { 'user-agent': 'dshopen-check' }
        });
        if (!response.ok) throw Error('Catalog unavailable');
        return response.json();
      }
      async function find(args) {
        if (!cache || Date.now() > cache.expires) {
          const [index, display] = await Promise.all([read('index.json'), read('display.json').catch(() => null)]);
          if (index.format !== 1 || !Array.isArray(index.plugins)) throw Error('Invalid catalog');
          cache = { index, display, expires: Date.now() + 300000 };
        }
        return search(cache.index, cache.display, args);
      }
      server = createMcpHandler(() => finderServer(find), { legacy:'stateless', responseMode:'json' });
      servers.set(env.SITE, server);
    }
    return server.fetch(request);
  }
};
