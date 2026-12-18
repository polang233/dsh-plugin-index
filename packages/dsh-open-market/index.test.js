import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import {Readable} from 'node:stream';
import { apply, ensureIndex, ensureMarketBundle, forgetIfTurnedOff, openMarket, outsideReload, INDEX_URL, MARKET_BUNDLE } from './index.js';

function market(urls = []) {
  return {
    urls,
    listIndexes() { return this.urls.map(url => ({ url })); },
    async setIndexes(next) { this.urls = next; }
  };
}

test('registered routes accept the authenticated WebServer owner and preserve task protection', async t => {
  const routes = new Map(), disposers = [], listeners = new Set();
  const owner = {principal: {kind: 'owner'}, signal: new AbortController().signal};
  const agent = {id: 'busy', status: 'running', runMaintenance: () => assert.fail('Cannot reserve a running Agent')};
  const bundles = ['demo', 'dsh-open-market'].map(name => ({name, installed: true, availability: 'profile', version: '1.0.0', source: name + '@^1.0.0', enabled: true, removable: true}));
  const manager = {listBundles: () => bundles, inspect: () => assert.fail('Unsafe inspection'), removeBundle: () => assert.fail('Unsafe removal'), installBundle: () => assert.fail('Unsafe installation')};
  const services = {agents: {list: () => [agent]}, workspaceRegistry: {list: () => []}};
  const root = {get: key => services[key], on: (_name, listener) => {listeners.add(listener); return () => listeners.delete(listener);}, waterfall: () => []};
  const scope = {...root, [Symbol.for('cordis.root')]: root, get root() {throw Error('Cannot access root without inject');},
    pluginManager: manager, connection: {admit: () => assert.fail('Already authenticated by WebServer')},
    effect(setup) {const dispose = setup(); if (dispose) disposers.push(dispose);},
    webServer: {register(route) {routes.set(route.path, route.handler); return () => routes.delete(route.path);}}};
  t.after(() => {disposers.reverse().forEach(dispose => dispose()); assert.equal(listeners.size, 0);});
  apply({...root, inject(names, setup) {if (names.includes('connection')) setup(scope);}});
  for (const handler of routes.values()) {
    for (const [peer, expected] of [[undefined, 503], [null, 403], [{...owner, principal: {kind: 'guest'}}, 403],
      [{principal: owner.principal}, 401], [{...owner, signal: AbortSignal.abort()}, 401]]) {
      let status;
      const req = {method: 'POST', peer: owner, headers: {'content-type': 'application/json'}};
      await handler(req, {writeHead(code) {status = code;}, end() {}}, peer);
      assert.equal(status, expected);
    }
  }
  async function request(path, body) {
    const req = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []), {method: body ? 'POST' : 'GET', headers: {'content-type': 'application/json'}});
    let result;
    await routes.get(path)(req, {writeHead: status => assert.equal(status, 200), end: value => {result = JSON.parse(value);}}, owner);
    return result;
  }
  assert.equal((await request('/dsh-open-market/update', {name: 'demo', spec: 'demo@2.0.0'})).code, 'tasks-active');
  assert.equal((await request('/dsh-open-market/self-update', {spec: 'dsh-open-market@2.0.0'})).code, 'tasks-active');
  assert.equal((await request('/dsh-open-market/manage', {action: 'toggle', name: 'demo', enabled: false})).code, 'tasks-active');
  const snapshot = await request('/dsh-open-market/manage');
  assert.equal(snapshot.jobs.length, 2);
  assert.equal(snapshot.activity.available, true);
  assert.equal(snapshot.activity.busy, true);
  agent.status = 'idle';
  assert.equal((await request('/dsh-open-market/manage')).activity.busy, false);
});

function manager(enabled = false, availability = 'installation', application = 'applied') {
  return {
    calls: [],
    async listBundles() { return [{ name: MARKET_BUNDLE, enabled, availability }]; },
    async setBundleEnabled(name, on) { this.calls.push([name, on]); enabled = on; return { application }; }
  };
}

const services = map => ({ get: name => map[name] });

test('adds the index after existing sources and records the profile marker', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opm-'));
  const fake = market(['https://example.org/index.json']);
  assert.equal(await ensureIndex(fake, { dir }), 'added');
  assert.deepEqual(fake.urls, ['https://example.org/index.json', INDEX_URL]);
  assert.deepEqual(JSON.parse(await readFile(join(dir, '.dsh-open-market.json'), 'utf8')).added, [INDEX_URL]);
});

test('respects a source the user removed after the first setup', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opm-'));
  const fake = market();
  await ensureIndex(fake, { dir });
  fake.urls = [];
  assert.equal(await ensureIndex(fake, { dir }), 'skipped');
  assert.deepEqual(fake.urls, []);
});

test('does not duplicate an index that is already configured', async () => {
  const fake = market([INDEX_URL]);
  fake.setIndexes = () => assert.fail('should not rewrite sources');
  assert.equal(await ensureIndex(fake, {}), 'present');
});

test('treats the earlier github.io address as the same index', async () => {
  const fake = market(['https://polang233.github.io/dsh-plugin-index/index.json']);
  fake.setIndexes = () => assert.fail('should not add a second copy');
  assert.equal(await ensureIndex(fake, {}), 'present');
});

test('switches on Custom plugin markets once, then leaves the choice to the user', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opm-'));
  const fake = manager(false);
  assert.equal(await ensureMarketBundle(fake, { dir }), 'enabled');
  assert.deepEqual(fake.calls, [[MARKET_BUNDLE, true]]);
  assert.equal(await ensureMarketBundle(manager(false), { dir }), 'skipped');
});

test('leaves an enabled market bundle alone and records it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opm-'));
  const fake = manager(true);
  assert.equal(await ensureMarketBundle(fake, { dir }), 'on');
  assert.deepEqual(fake.calls, []);
  assert.equal(JSON.parse(await readFile(join(dir, '.dsh-open-market.json'), 'utf8')).marketBundle, true);
});

test('reports a DSH without the market bundle', async () => {
  assert.equal(await ensureMarketBundle(manager(false, 'missing'), {}), 'unavailable');
});

test('/open-market puts back a source the user removed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opm-'));
  const fake = market();
  await ensureIndex(fake, { dir });
  fake.urls = [];
  const result = await openMarket(services({ pluginMarket: fake }), { url: INDEX_URL, dir });
  assert.equal(result.kind, 'success');
  assert.deepEqual(fake.urls, [INDEX_URL]);
});

test('/open-market switches the market bundle back on and clears the removed marker', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opm-'));
  await ensureIndex(market(), { dir });
  await ensureMarketBundle(manager(true), { dir });
  const fake = manager(false);
  const result = await openMarket(services({ pluginManager: fake }), { url: INDEX_URL, dir });
  assert.equal(result.kind, 'success');
  assert.deepEqual(fake.calls, [[MARKET_BUNDLE, true]]);
  assert.equal(await ensureIndex(market(), { dir }), 'added');
});

test('/open-market explains when the bundle is not available', async () => {
  const result = await openMarket(services({ pluginManager: manager(false, 'missing') }), { url: INDEX_URL });
  assert.equal(result.kind, 'error');
});

test('reports a market bundle that takes effect at the next start', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opm-'));
  assert.equal(await ensureMarketBundle(manager(false, 'installation', 'restart-required'), { dir }), 'restart');
  const result = await openMarket(services({ pluginManager: manager(false, 'installation', 'restart-required') }), { url: INDEX_URL, dir });
  assert.match(result.text, /重启 DSH/);
});

function plugins({ rowEnabled = true, bundleEnabled = true } = {}) {
  return {
    async listBundles() { return [{ name: 'dsh-open-market', enabled: bundleEnabled }]; },
    async listPlugins() { return [{ patchId: 'open-market', enabled: rowEnabled }]; }
  };
}

test('switching the plugin off and on again adds a removed index back', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opm-'));
  const fake = market();
  await ensureIndex(fake, { dir });
  fake.urls = [];
  assert.equal(await forgetIfTurnedOff(plugins({ rowEnabled: false }), dir), true);
  assert.equal(await ensureIndex(fake, { dir }), 'added');
  assert.equal(await ensureMarketBundle(manager(true), { dir }), 'on');
});

test('removing the plugin bundle also counts as switching it off', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opm-'));
  await ensureIndex(market(), { dir });
  assert.equal(await forgetIfTurnedOff(plugins({ bundleEnabled: false }), dir), true);
});

test('an unrelated plugin change keeps a removed index removed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opm-'));
  const fake = market();
  await ensureIndex(fake, { dir });
  fake.urls = [];
  assert.equal(await forgetIfTurnedOff(plugins(), dir), false);
  assert.equal(await ensureIndex(fake, { dir }), 'skipped');
});

test('profile writes leave the HMR transaction that loads the plugin', async () => {
  const executing = new AsyncLocalStorage();
  const ctx = services({ hmr: { executing } });
  const inside = await executing.run(true, () => outsideReload(ctx, async () => executing.getStore()));
  assert.equal(inside, undefined);
});

test('profile writes run directly without HMR', async () => {
  assert.equal(await outsideReload(services({}), async () => 'ran'), 'ran');
});

test('only brand-new top-level conversations count as new for Auto review', async () => {
  const { isNewConversation } = await import('./auto-review/index.js');
  const session = (header, firstLiveSeq = 0) => ({ header: { id: 's', isSeeded: false, ...header }, firstLiveSeq });
  assert.equal(isNewConversation(session({})), true);
  assert.equal(isNewConversation(session({}, 12)), false, 'restored from disk');
  assert.equal(isNewConversation(session({ isSeeded: true })), false, 'forked or seeded');
  assert.equal(isNewConversation(session({ origin: 'subagent' })), false, 'delegated child');
  assert.equal(isNewConversation(session({ parentSession: 'p' })), false, 'child of another session');
  assert.equal(isNewConversation(undefined), false);
});

test('Auto review is switched on only when it is shipped and off', async () => {
  const { ensureAutoReviewBundle, AUTO_REVIEW_BUNDLE } = await import('./auto-review/index.js');
  const manager = (bundle, application = 'applied') => {
    const calls = [];
    return { calls, listBundles: async () => bundle ? [bundle] : [], setBundleEnabled: async (...args) => { calls.push(args); return { application }; } };
  };
  const off = manager({ name: AUTO_REVIEW_BUNDLE, enabled: false });
  assert.equal(await ensureAutoReviewBundle(off), 'enabled');
  assert.deepEqual(off.calls, [[AUTO_REVIEW_BUNDLE, true]]);
  assert.equal(await ensureAutoReviewBundle(manager({ name: AUTO_REVIEW_BUNDLE, enabled: false }, 'restart-required')), 'restart');
  const on = manager({ name: AUTO_REVIEW_BUNDLE, enabled: true });
  assert.equal(await ensureAutoReviewBundle(on), 'on');
  assert.deepEqual(on.calls, []);
  assert.equal(await ensureAutoReviewBundle(manager(undefined)), 'unavailable');
  assert.equal(await ensureAutoReviewBundle(manager({ name: AUTO_REVIEW_BUNDLE, availability: 'missing' })), 'unavailable');
});

test('a new conversation switches to Auto review; others keep their preset', async () => {
  const { apply } = await import('./auto-review/index.js');
  const listeners = new Map();
  const sets = [];
  const warnings = [];
  const ctx = {
    logger: () => ({ warn: (...args) => warnings.push(args), info() {} }),
    inject(names, callback) {
      if (names[0] === 'permissionPresets') callback({ ...ctx, permissionPresets: { set(session, name) {
        assert.equal(session.writable, true);
        if (session.header.id === 'unavailable') throw new Error('Auto review is unavailable');
        sets.push([session.header.id, name]);
      } } });
    },
    on(event, listener) { listeners.set(event, listener); }
  };
  apply(ctx);
  const session = (id, header = {}, firstLiveSeq = 0) => ({header: {id, isSeeded: false, ...header}, firstLiveSeq, writable: false});
  const start = (session, source = 'startup') => {
    listeners.get('session/created')?.(session);
    session.writable = true;
    listeners.get('agent/created')?.({agent: {session}, source});
  };
  start(session('new'));
  start(session('old', {}, 5), 'resume');
  start(session('empty-resume'), 'resume');
  start(session('cleared'), 'clear');
  start(session('compacted'), 'compact');
  start(session('fork', {isSeeded: true}));
  start(session('child', {origin: 'subagent', parentSession: 'p'}));
  start(session('unavailable'));
  assert.deepEqual(sets, [['new', 'auto']]);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].at(-1), 'Auto review is unavailable');
});
