import { satisfies } from 'semver';
// Mirror the standalone DSH client. The parity test guards the daily order.
function localDay() {
  const date = new Date();
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function featuredPool(entries, likes, day) {
  const ranked = [...entries].sort(recommendedOrder);
  const scores = new Map(ranked.map((entry, rank) => [entry.name,
    (Number(likes[entry.name]) || 0) * 10 + (ranked.length <= 1 ? 100 : 100 * (1 - rank / (ranked.length - 1)))]));
  const pool = ranked.filter(entry => entry.installation.status === 'not-installed' && !isPluginMarket(entry))
    .sort((a, b) => scores.get(b.name) - scores.get(a.name) || recommendedOrder(a, b)).slice(0, 30);
  // Stable input ordering plus a date-seeded Fisher–Yates shuffle is independent of locale and input order.
  let seed = 2166136261;
  for (let i = 0; i < day.length; i++) seed = Math.imul(seed ^ day.charCodeAt(i), 16777619) >>> 0;
  function random() {
    seed = (seed + 0x6D2B79F5) >>> 0;
    let value = Math.imul(seed ^ (seed >>> 15), seed | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  // Keep the DSH first nine intact and expose the rest of the same shuffle for paging.
  return pool;
}

// Plugins whose main purpose is to browse, install or manage other DSH plugins, this one included. Inside a market
// the recommendation places go to plugins that add a function: these are left out of today's picks and follow the
// rest in the recommended order. Search, the leaderboards and every other order treat them like any plugin.
const PLUGIN_MARKETS = new Set(['dsh-open-market', 'dshmarket', 'dsh-plugin', '@linxin666/dsh-client-ui-market',
  '@noob-stupid/dsh-plugin-console', '@stolyarovmn/dsh-ui-registry-aggregator', '@vibedev-si/dsh-ecosystem']);
const isPluginMarket = entry => PLUGIN_MARKETS.has(entry.name);

function recommendedOrder(a, b) {
  const difference = (b.metadata?.sortKeys?.recommended ?? 0) - (a.metadata?.sortKeys?.recommended ?? 0);
  // A language-independent tie break keeps the daily pick identical for the same index and local date.
  return difference || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

const origin = 'https://dshopen.org/';
const id = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/;
const version = /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/;
const icon = /^icons\/[a-f0-9]{64}\.(?:svg|png|jpg|webp)$/;
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : undefined;
const localize = value => typeof value === 'string' ? { en: value, zh: value } : value ?? {};

export function catalogFor(index, likes, installed, day = localDay(), extras = {}) {
  const items = index.plugins.filter(p => typeof p.name === 'string' && id.test(p.name) && p.versions?.length)
    .map(p => ({ ...p, installation: { status: installed.has(p.name) ? 'installed' : 'not-installed' } }));
  const daily = featuredPool(items, likes, day).map(p => p.name);
  const plugins = items.map(p => {
    const v = p.versions[0];
    const review = extras.reviews?.[p.name];
    return {
      name: p.name, title: localize(p.title), category: p.metadata?.category,
      description: Object.fromEntries(Object.entries(localize(p.description)).map(([lang, value]) =>
        [lang, String(value).replace(/^★\s*[\d,.\s]+(?:│\s*|$)/, '')])),
      stars: count(p.metadata?.sortKeys?.['github-stars']),
      downloads: count(extras.downloads?.[p.name]),
      likes: count(likes[p.name]) ?? (extras.likesAvailable === false ? undefined : 0),
      added: Date.parse(extras.added?.[p.name]) || 0,
      ...(review?.version === v.version && ['static-security', 'package'].includes(review?.scope) ? { review: review.scope } : {}),
      ...(extras.runtime && typeof v.engines?.dsh === 'string' && v.engines.dsh.trim()
        ? { fits: satisfies(extras.runtime, v.engines.dsh, { includePrerelease: true }) } : {}),
      dsh: v.engines?.dsh, version: v.version,
      ...(icon.test(p.icon) ? { icon: origin + p.icon } : {}),
      ...(v.source?.type === 'npm' && version.test(v.version) ? { install: p.name + '@' + v.version } : {})
    };
  });
  const categories = Object.fromEntries(Object.entries(index.metadata?.categories ?? {}).map(([k, v]) => [k, localize(v.title)]));
  return { plugins, categories, daily, day };
}

export function dailyFeed(request = fetch, storage) {
  let cached, pending, restored = false;
  async function fetchJson(path, base = origin) {
    const response = await request(base + path, { redirect: 'error', signal: AbortSignal.timeout(25000) });
    if (!response.ok) throw Error('network');
    return response.json();
  }
  async function load() {
    const [index, likes, display, added] = await Promise.all([
      fetchJson('index.json').catch(() => fetchJson('index.json', 'https://dshopen.polang.workers.dev/')),
      fetchJson('likes.json').catch(() => null),
      fetchJson('display.json').catch(() => null),
      fetchJson('added.json').catch(() => null)
    ]);
    if (index.format !== 1 || !index.plugins?.length) throw Error('network');
    // Persist only public inputs. Recompute selections with the current
    // profile on every request, including after a restart or date change.
    const reviews = Object.fromEntries(Object.entries(display?.plugins ?? {}).flatMap(([name, item]) => {
      const review = item?.signals?.maintainerReview;
      return review ? [[name, { version: review.version, scope: review.scope }]] : [];
    }));
    const downloads = Object.fromEntries(Object.entries(display?.plugins ?? {}).flatMap(([name, item]) => {
      const value = count(item?.signals?.downloads);
      return value === undefined ? [] : [[name, value]];
    }));
    cached = { index, reviews, downloads: display?.plugins ? downloads : (cached?.downloads ?? {}),
      added: added?.packages ?? {}, likes: likes?.likes ?? cached?.likes ?? {},
      likesAvailable: !!likes?.likes || !!cached?.likesAvailable, fetched: Date.now(),
      until: Date.now() + (likes?.likes && display?.plugins ? 600000 : 60000) };
    if (storage) await storage.save(cached).catch(() => {});
  }
  return async (installed, runtime) => {
    if (!restored && storage) {
      restored = true;
      const old = await storage.read().catch(() => null);
      if (old?.index?.format === 1 && old.index.plugins?.length && old.likes &&
          old.fetched <= Date.now() && old.until <= old.fetched + 600000) cached = old;
    }
    if (!cached || !cached.downloads || Date.now() > cached.until) {
      pending ??= load().finally(() => { pending = null; });
      if (!cached || Date.now() - cached.fetched > 86400000) await pending;
      else if (!cached.downloads) await pending.catch(() => {});
      else pending.catch(() => {});
    }
    const result = catalogFor(cached.index, cached.likes, installed, localDay(), {
      reviews: cached.reviews, added: cached.added, downloads: cached.downloads, likesAvailable: cached.likesAvailable, runtime
    });
    if (Date.now() > cached.until) result.cached = true;
    return result;
  };
}
