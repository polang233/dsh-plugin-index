import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir, rm, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { handler, launchId, listen } from '../packages/magpie-dsh-companion/service.js';
import { createManager } from '../packages/magpie-dsh-companion/manager.js';

async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'companion-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const dir = join(home, 'profiles/desktop');
  const file = join(dir, 'package.json');
  const pkg = join(dir, 'node_modules/demo/package.json');
  await mkdir(join(dir, 'node_modules/demo'), { recursive: true });
  const bundles = ['@deepseek-ai/core', 'demo', 'broken', '@deepseek-ai/manager'];
  const original = { dsh: { profile: { bundles } }, dependencies: { demo: '1.0.0', broken: 'file:../broken' }, private: true };
  const install = version => writeFile(pkg, JSON.stringify({ name: 'demo', version, engines: { dsh: '>=0.1.7-rc.1 <0.3.0' }, dsh: { bundle: { patch: './test.yml' } } }));
  await install('1.0.0');
  await writeFile(file, JSON.stringify(original));
  await writeFile(join(dir, 'pnpm-lock.yaml'), 'demo: 1.0.0');
  const calls = [];
  const run = async args => {
    if (args[0] === '--version') return '0.3.0-rc.4';
    calls.push(args);
    assert.deepEqual(args.slice(0, 3), ['plugin', '--profile', 'desktop']);
    assert.equal(args.at(-1), '--config.ignore-scripts=true');
    const data = JSON.parse(await readFile(file));
    if (args[3] === 'remove') {
      delete data.dependencies.demo;
      if (!Object.keys(data.dependencies).length) delete data.dependencies;
      data.dsh.profile.bundles = data.dsh.profile.bundles.filter(n => n !== 'demo');
      await unlink(pkg);
    } else if (args[3] === 'add') {
      assert.equal(args[4], 'demo@2.0.0');
      data.dependencies.demo = '2.0.0';
      await install('2.0.0');
    } else {
      assert.equal(args[4], '--frozen-lockfile');
      await install(data.dependencies.demo);
    }
    await writeFile(file, JSON.stringify(data));
  };
  const versions = async () => new Map([['demo',{version:'2.0.0', engines:{dsh:'>=0.1.7-rc.1 <0.3.0'}}]]);
  const manage = createManager({ home, cli: 'fixture', run, versions });
  const apply = (state, action, extra = {}) => manage({action, confirm:true, revision:state.revision, ...extra});
  return { home, file, manage, apply, original, calls };
}

test('offline rescue keeps system bundles, backs up first and restores exact ordering', async t => {
  const { file, manage, apply, original, calls } = await fixture(t);
  const state = await manage({action:'list'});
  assert.deepEqual(state.rows.map(r => r.name), ['demo','broken']);
  assert.equal(state.rows[1].broken, true);
  const off = await apply(state,'disable',{name:'demo'});
  assert.equal(off.rows.find(r => r.name === 'demo').enabled,false);
  await assert.rejects(apply(off,'enable',{name:'broken'}), /incompatible/);
  const on = await apply(off,'enable',{name:'demo'});
  assert.equal(on.rows.find(r => r.name === 'demo').enabled,true);
  const rescued = await apply(on,'rescue');
  assert.deepEqual(JSON.parse(await readFile(file)).dsh.profile.bundles,['@deepseek-ai/core','@deepseek-ai/manager']);
  await apply(rescued,'restore',{id:off.history[0]});
  assert.deepEqual(JSON.parse(await readFile(file)),original);
  assert.deepEqual(calls,[]);
});

test('management rejects stale requests, built-ins, paths and busy profiles', async t => {
  const { manage, apply, file } = await fixture(t);
  const state = await manage({action:'list'});
  await assert.rejects(manage({action:'rescue',revision:state.revision}), /invalid/);
  for (const name of ['@deepseek-ai/core','../path','demo;echo']) await assert.rejects(apply(state,'remove',{name}), /invalid/);
  await assert.rejects(apply(state,'restore',{id:'../path'}), /invalid/);
  await writeFile(file+'.lock','12345');
  await assert.rejects(apply(state,'rescue'),/busy/);
  await unlink(file+'.lock');
  await writeFile(file,(await readFile(file))+' ');
  await assert.rejects(apply(state,'rescue'),/stale/);
});

test('only a checked release can update and removal can be reversed from a snapshot', async t => {
  const { manage, apply, calls } = await fixture(t);
  const state = await manage({action:'check'});
  await assert.rejects(apply(state,'update',{name:'demo',version:'3.0.0'}), /stale/);
  const updated = await apply(state,'update',{name:'demo',version:'2.0.0'});
  assert.equal(updated.rows[0].version,'2.0.0');
  const removed = await apply(updated,'remove',{name:'demo'});
  assert.equal(removed.rows.some(r=>r.name==='demo'),false);
  const restored = await apply(removed,'restore',{id:removed.history.find(id=>!updated.history.includes(id))});
  assert.equal(restored.rows[0].version,'2.0.0');
  assert.deepEqual(calls.map(a=>a[3]),['add','remove','install']);
});

test('damaged profile can still list snapshots and recover', async t => {
  const { manage, apply, file } = await fixture(t);
  const rescued = await apply(await manage({action:'list'}),'rescue');
  await writeFile(file,'{broken');
  const state = await manage({action:'list'});
  assert.equal(state.broken,true);
  const repaired = await apply(state,'restore',{id:rescued.history[0]});
  assert.equal(repaired.broken,false);
});

test('removing the last package may delete the dependencies field', async t => {
  const { manage, apply, file } = await fixture(t);
  const manifest = JSON.parse(await readFile(file));
  delete manifest.dependencies.broken;
  manifest.dsh.profile.bundles = ['demo'];
  await writeFile(file, JSON.stringify(manifest));
  const empty = await apply(await manage({action:'list'}), 'remove', {name:'demo'});
  assert.equal(empty.broken, false);
  assert.equal(empty.rows.length, 0);
  assert.equal((await apply(empty, 'restore', {id:empty.history[0]})).rows[0].version, '1.0.0');
});

test('only the per-host Magpie key grants access, never the public CSP nonce', async t => {
  const { manage, home } = await fixture(t);
  const host = '127.0.0.1:37481';
  const secret = 'test-secret';
  const route = handler(manage,37481,{manager:'__NONCE__',home:'Home'},secret, async installed => ({ excluded:[...installed] }));
  const get = await route(new Request('http://'+host+'/',{headers:{host}}));
  const nonce = await get.text();
  const post = (data,headers={}) => route(new Request('http://'+host+'/api',{method:'POST',
    headers:{host,origin:'null','content-type':'application/json','x-companion':secret,...headers},body:JSON.stringify(data)}));
  assert.ok(!nonce.includes(secret));
  assert.equal((await post({action:'list'}, {'x-companion':nonce})).status,403);
  assert.equal((await post({action:'today'}, {'x-companion':''})).status,403);
  const summary = await (await post({action:'summary'})).json();
  assert.equal(summary.installed,2);
  assert.equal(summary.enabled,2);
  const today = await (await post({action:'today'})).json();
  assert.deepEqual(today.market.excluded,['demo','broken']);
  for (const headers of [{host:'other.invalid'},{origin:'https://example.org'},{'x-companion':'invalid'}]) {
    assert.equal((await post({action:'list'},headers)).status,403);
  }
  const list = await (await post({action:'list'})).json();
  assert.equal(list.rows.length,2);
  assert.ok(!JSON.stringify(list).includes(home));
});

test('the Magpie launch route carries the session across both views without a fragment', async () => {
  const secret = 'per-process-key';
  const host = '127.0.0.1:37481';
  const get = path => new Request('http://' + host + path, {headers:{host}});
  const html = '<html lang="en">';
  const route = handler(async()=>({}),37481,{manager:html+'manager',home:html+'home'},secret);
  for (const page of ['home','manage']) {
    const path = '/session/' + launchId(secret) + '/zh/dark/' + page;
    assert.ok(!path.includes(secret));
    const result = await (await route(get(path))).text();
    assert.match(result,/lang="zh" data-theme="dark" data-session="per-process-key"/);
    assert.ok(result.endsWith(page === 'manage' ? 'manager' : 'home'));
    assert.equal((await route(get(path.replace(launchId(secret),launchId('expired'))))).status,403);
  }
  assert.ok(!(await (await route(get('/home'))).text()).includes(secret));
});

test('manager retries when Magpie briefly overlaps plugin hosts', async () => {
  let attempts = 0;
  const fn = () => {
    if (++attempts < 3) throw Object.assign(Error('busy'),{code:'EADDRINUSE'});
    return 'listening';
  };
  assert.equal(await listen(fn,{},async()=>{}),'listening');
  assert.equal(attempts,3);
  await assert.rejects(listen(()=>{throw Error('different');},{}),/different/);
});

test('only authenticated, exact project links reach the system browser', async () => {
  const host = '127.0.0.1:37481';
  const opened = [];
  const route = handler(null,37481,{},'session',undefined,undefined,undefined,url => opened.push(url));
  const open = (url, key = 'session') => route(new Request('http://' + host + '/api', {
    method: 'POST', headers:{host,origin:'null','content-type':'application/json','x-companion':key},
    body:JSON.stringify({ action:'openProject', url })
  }));
  const github = 'https://github.com/polang233/dsh-plugin-index';
  assert.equal((await open(github, '')).status,403);
  for (const url of ['file:///tmp',github+'?other', 'https://dshopen.org.invalid/', github+'/../other']) {
    assert.equal((await open(url)).status,400);
  }
  for (const url of [github, 'https://dshopen.org/zh/', github+'/issues/new?template=plugin-add.yml']) {
    assert.equal((await open(url)).status,200);
  }
  assert.equal(opened.length,3);
  assert.equal(opened[0],github);
});
