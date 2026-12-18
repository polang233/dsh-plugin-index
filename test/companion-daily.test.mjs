import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { catalogFor, dailyFeed } from '../packages/magpie-dsh-companion/daily.js';

const image = 'icons/' + 'a'.repeat(64) + '.webp';
const plugins = Array.from({ length: 80 }, (_, i) => ({
  name: i ? 'p-' + i : 'dshmarket',
  icon: i === 1 ? 'https://example.org/external' : image,
  metadata: { sortKeys: { recommended: 80 - i } },
  versions: [{version:'1.0.0',source:{type:'npm'}}]
}));
const index = {format:1,plugins};
const likes = { 'p-76':200, 'p-8':120, dshmarket:1000 };

test('companion mirrors the DSH daily order and excludes installed packages and markets', async () => {
  const source = await readFile(new URL('../packages/dsh-open-market/client.js', import.meta.url), 'utf8');
  const client = runInNewContext(source.slice(source.indexOf('    function featuredPool('), source.indexOf('    function latestPublication(')) + '\nfeaturedPool');
  const installed = new Set(['p-8','p-1']);
  const entries = plugins.map(p => ({ ...p, installation:{status:installed.has(p.name)?'installed':'not-installed'} }));
  for (const day of ['2026-12-18','2026-12-19']) {
    const catalog = catalogFor(index,likes,installed,day);
    const expected = Array.from(client(entries,likes,day), p => p.name);
    assert.equal(catalog.daily.length,9);
    assert.deepEqual(catalog.daily,expected);
    assert.ok(catalog.daily.every(name => name !== 'dshmarket' && !installed.has(name)));
    assert.equal(catalog.plugins[1].icon,undefined);
    assert.equal(catalog.plugins[2].icon,'https://dshopen.org/' + image);
  }
});

test('daily feed caches public requests, recomputes exclusions and sends no profile data', async () => {
  const requests = [];
  const feed = dailyFeed(async url => {
    requests.push(url);
    return url.endsWith('index.json') ? Response.json(index) : new Response(null,{status:503});
  });
  const first = await feed(new Set());
  const second = await feed(new Set(first.daily));
  assert.ok(second.daily.every(name => !first.daily.includes(name)));
  assert.deepEqual(requests,['https://dshopen.org/index.json','https://dshopen.org/likes.json']);
});

test('a new host can reuse the market snapshot without caching local selections', async () => {
  let stored;
  const storage = { async read() { return stored; }, async save(data) { stored = data; } };
  const first = dailyFeed(async url => Response.json(url.endsWith('likes.json') ? {likes} : index), storage);
  const before = await first(new Set(['private-plugin']));
  assert.ok(!JSON.stringify(stored).includes('private-plugin'));
  const second = dailyFeed(async () => { throw Error('no network'); }, storage);
  const after = await second(new Set(before.daily));
  assert.equal(after.daily.length,9);
  assert.ok(!after.daily.some(name => before.daily.includes(name)));
});
