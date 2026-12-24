import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes, createHash } from 'node:crypto';
import { readFile, writeFile, rename, lstat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createManager, privateDirectory } from './manager.js';
import { dailyFeed } from './daily.js';

// The embedded page cannot reliably open popups. Only launch known project
// links on an authenticated request, never a destination taken from the catalog.
const projectLinks = new Set([
  'https://github.com/polang233/dsh-plugin-index',
  'https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-add.yml',
  'https://dshopen.org/', 'https://dshopen.org/zh/'
]);
async function openProject(url) {
  const [program, ...args] = process.platform === 'win32' ? ['rundll32.exe', 'url.dll,FileProtocolHandler']
    : process.platform === 'darwin' ? ['/usr/bin/open'] : ['xdg-open'];
  await promisify(execFile)(program, [...args, url], { shell: false, windowsHide: true, timeout: 10000 });
}

const codes = new Set(['cli','no-cli','busy','unsafe-file','network','profile','invalid','verify','incompatible','stale','no-repair']);
const key = () => randomBytes(24).toString('hex');

// Desktop webviews can strip fragments on cross-origin frame navigation.
// A private launch route grants access to the local page. The API key itself
// never appears in the URL, in a referrer or in the unauthenticated HTML.
export const launchId = secret => createHash('sha256').update(secret).digest('hex');
export function handler(manage, port, pages, secret, feed = dailyFeed(), routeId = launchId(secret), plans, open = openProject) {
  const origin = 'http://127.0.0.1:' + port;
  const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
  return async request => {
    const url = new URL(request.url);
    const from = request.headers.get('origin');
    const cors = { 'access-control-allow-origin': from === 'null' ? 'null' : origin };
    const reply = (data, status = 200) => Response.json(data, { status, headers: { ...headers, ...cors } });
    if (request.headers.get('host') !== url.host || url.origin !== origin || url.search) return reply({}, 403);
    const route = /^\/session\/([a-f0-9]{64})\/(en|zh)\/(dark|light)\/(home|manage)$/.exec(url.pathname);
    const authorized = route && secret && route[1] === routeId;
    if (request.method === 'GET' && route && !authorized) {
      return new Response(route[2] === 'zh' ? '连接已过期，请在 Magpie 中重新启用大肥鱼助手。'
        : 'Connection expired. Re-enable DSH Companion in Magpie.', {
        status: 403, headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' }
      });
    }
    if (request.method === 'GET' && (authorized || ['/', '/home'].includes(url.pathname))) {
      const nonce = key();
      const source = url.pathname === '/' || route?.[4] === 'manage' ? pages.manager : pages.home;
      const page = source.replace('<html lang="en">', () => authorized
        ? '<html lang="' + route[2] + '" data-theme="' + route[3] + '" data-session="' + secret + '">'
        : '<html lang="en">');
      return new Response(page.replaceAll('__NONCE__', nonce), { headers: {
        ...headers, 'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors wails: http://wails.localhost https://wails.localhost; " +
          "script-src 'nonce-" + nonce + "'; style-src 'nonce-" + nonce + "'; img-src data: https://dshopen.org/icons/; connect-src " + origin
      } });
    }
    if (url.pathname !== '/api' || (from !== origin && from !== 'null')) return reply({}, 403);
    if (request.method === 'OPTIONS') return new Response(null, { headers: {
      ...cors, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type, x-companion'
    } });
    if (request.method !== 'POST' || !secret || request.headers.get('x-companion') !== secret ||
        request.headers.get('content-type') !== 'application/json') return reply({error:'locked'}, 403);
    try {
      const action = await request.json();
      if (action.action === 'openProject') {
        if (!projectLinks.has(action.url)) return reply({error:'invalid'}, 400);
        await open(action.url);
        return reply({ok:true});
      }
      if (action.action === 'plan' && plans) {
        if (action.names !== undefined) {
          if (!Array.isArray(action.names) || action.names.length > 20 || action.names.some(name =>
            typeof name !== 'string' || name.length > 214 || !/^(?:@[a-z0-9._~-]+\/)?[a-z0-9][a-z0-9._~-]*$/.test(name))) return reply({error:'invalid'}, 400);
          await plans.save([...new Set(action.names)]);
          return reply({ok:true});
        }
        return reply(await plans.read().catch(() => []));
      }
      if (['summary', 'today'].includes(action.action)) {
        const profile = await manage({action:'list'}).catch(() => null);
        const rows = profile?.rows ?? [];
        const status = profile && !profile.broken ? { runtime: profile.runtime, installed: rows.length,
          enabled: rows.filter(row => row.enabled).length } : null;
        if (action.action === 'summary') return reply(status);
        const market = await feed(new Set(rows.map(row => row.name)), profile?.runtime).catch(() => null);
        return reply({ status, market });
      }
      return reply(await manage(action));
    } catch (error) {
      return reply({ error: codes.has(error.message) ? error.message : 'profile' }, 400);
    }
  };
}

async function templates() {
  const read = file => readFile(new URL('./' + file, import.meta.url), 'utf8');
  const [styles, script, html, page, css, offline, app, logo] = await Promise.all([
    read('manager/style.css'), read('manager/app.js'), read('manager/index.html'),
    read('page/index.html'), read('page/style.css'), read('page/picks.js'), read('page/page.js'),
    readFile(new URL('./page/whale.png', import.meta.url), 'base64')
  ]);
  const manager = html.replace('/*STYLE*/', () => styles).replace('/*APP*/', () => script);
  const panel = html.slice(html.indexOf('<p id="mode"'), html.indexOf('</main>'));
  const home = page.replace('<!--MANAGEMENT-->', () => panel).replace('<script src="_magpie/bridge.js"></script>', '')
    .replace('<link rel="stylesheet" href="style.css">', () => '<style nonce="__NONCE__">' + css + '</style>')
    .replace('<script src="picks.js" defer></script>', '')
    .replace('<script src="page.js" defer></script>', '')
    .replace('src="whale.png"', 'src="data:image/png;base64,' + logo + '"')
    .replace('</body>', () => '<script nonce="__NONCE__">window.localCompanion = true;\n' + offline + '\nwindow.mountManager = (connection, onState) => {\n' + script + '\n};\n' + app + '</script></body>');
  return { manager, home };
}

// Magpie starts a replacement host before the previous one releases
// the service port. Wait for that handoff before advertising a new route.
export async function listen(serve, options, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  for (let attempt = 0; ; attempt++) {
    try { return serve(options); }
    catch (error) {
      if (error.code !== 'EADDRINUSE' || attempt >= 8) throw error;
      await wait(Math.min(100 * 2 ** attempt, 600));
    }
  }
}

function marketStorage(dir, file = 'market.json') {
  const path = new URL(file, dir);
  return {
    async read() { return JSON.parse(await readFile(path, 'utf8')); },
    async save(data) {
      const temp = new URL(key() + '.tmp', dir);
      await writeFile(temp, JSON.stringify(data), { mode: 0o600, flag: 'wx' });
      await rename(temp, path);
    }
  };
}

// Magpie can retain the iframe across host restarts. Keep the launch
// route during a short restart window, but always rotate the API secret.
export async function recentLaunch(path) {
  try {
    const stat = await lstat(path);
    const age = Date.now() - stat.mtimeMs;
    if (!stat.isFile() || stat.size > 128 || age < 0 || age > 30 * 60_000) return;
    if (process.platform !== 'win32' && (stat.uid !== process.getuid() || stat.mode & 0o077)) return;
    const script = await readFile(path, 'utf8');
    return /^window\.startCompanion\("([a-f0-9]{64})"\);$/.exec(script)?.[1];
  } catch { return undefined; }
}

export async function startManager(port) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid DSH Companion port');
  const secret = key();
  const dir = new URL('./page/.local/', import.meta.url);
  await privateDirectory(fileURLToPath(dir));
  const launch = new URL('launch-' + port + '.js', dir);
  const previous = await recentLaunch(launch);
  const routeId = previous ?? launchId(secret);
  const privateDir = new URL('./.local/', import.meta.url);
  await privateDirectory(fileURLToPath(privateDir));
  const server = await listen(options => Bun.serve(options), { hostname: '127.0.0.1', port, maxRequestBodySize: 8192, idleTimeout: 0,
    fetch: handler(createManager(), port, await templates(), secret, dailyFeed(fetch, marketStorage(dir)), routeId, marketStorage(privateDir, 'setup.json')) });
  try {
    // Magpie serves only files in the page folder to its sandbox. Keep the
    // launch file private and outside the build, one per host port. Never include this directory in distributed packages.
    if (!previous) {
      const temp = new URL(key() + '.tmp', dir);
      await writeFile(temp, 'window.startCompanion("' + routeId + '");', { flag: 'wx', mode: 0o600 });
      await rename(temp, launch);
    }
    server.unref();
    return server;
  } catch (error) {
    server.stop(true);
    throw error;
  }
}
