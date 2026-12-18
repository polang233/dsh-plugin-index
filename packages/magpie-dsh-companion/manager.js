// Offline management of DSH Desktop's profile. Only DSH itself changes
// dependencies. Bundle selection is an ordered array in the profile manifest.
import { compare, satisfies } from 'semver';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { lstat, mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';

const execute = promisify(execFile);
const valid = name => typeof name === 'string' && name.length <= 214 &&
  /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/.test(name);
const community = name => valid(name) && !name.startsWith('@deepseek-ai/');
const semver = /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/;
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const fail = code => { throw new Error(code); };
const snapshotId = /^\d{13}-(?:enable|disable|update|remove|rescue|restore)-[0-9a-f-]{36}\.json$/;

async function regular(path, limit, optional = false) {
  const stat = await lstat(path).catch(error => {
    if (optional && error.code === 'ENOENT') return null;
    throw error;
  });
  if (!stat) return null;
  if (!stat.isFile() || stat.size > limit) fail('unsafe-file');
  return readFile(path, 'utf8');
}

async function atomic(path, value) {
  const tmp = path + '.' + randomUUID();
  await writeFile(tmp, value, { flag: 'wx', mode: 0o600 });
  try { await rename(tmp, path); }
  finally { await unlink(tmp).catch(() => {}); }
}

export async function privateDirectory(path) {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const stat = await lstat(path);
  if (!stat.isDirectory() || (process.platform !== 'win32' && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) fail('unsafe-file');
}

function parse(raw) {
  const manifest = JSON.parse(raw);
  if (manifest.dependencies === undefined) manifest.dependencies = {};
  const list = manifest?.dsh?.profile?.bundles;
  if (!Array.isArray(list) || !list.every(valid) || !manifest.dependencies || typeof manifest.dependencies !== 'object'
      || Array.isArray(manifest.dependencies)) fail('profile');
  return manifest;
}

function desktopCli() {
  const mac = '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
  if (process.platform === 'darwin' && Bun.file(mac).size) return mac;
  const cli = Bun.which('dsh');
  return cli && isAbsolute(cli) && !/\.(bat|cmd)$/i.test(cli) ? cli : null;
}

function command(home, cli) {
  return async args => {
    if (!cli) fail('no-cli');
    const env = { DSH_HOME: home };
    for (const key of ['PATH', 'HOME', 'USER', 'USERPROFILE', 'SystemRoot', 'LOCALAPPDATA', 'APPDATA', 'TMPDIR', 'TEMP', 'TMP', 'LANG']) {
      if (process.env[key]) env[key] = process.env[key];
    }
    try {
      const { stdout } = await execute(cli, args, {
        cwd: homedir(), windowsHide: true, shell: false, env, maxBuffer: 4 * 1024 * 1024,
        timeout: args[0] === '--version' ? 8000 : 300000
      });
      return stdout;
    } catch { fail('cli'); }
  };
}

async function marketVersions() {
  const response = await fetch('https://dshopen.org/index.json', { redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (!response.ok) fail('network');
  const index = await response.json();
  if (index.format !== 1 || !Array.isArray(index.plugins)) fail('network');
  return new Map(index.plugins.flatMap(p => {
    const v = p.versions?.[0];
    return community(p.name) && v?.source?.type === 'npm' && semver.test(v.version) &&
      v.source.registry === 'https://registry.npmjs.org/' ? [[p.name, v]] : [];
  }));
}

export function createManager({
  home = process.env.DSH_HOME || join(homedir(), '.dsh'),
  cli = desktopCli(), run = command(home, cli), versions = marketVersions
} = {}) {
  if (!isAbsolute(home)) fail('profile');
  const dir = join(home, 'profiles', 'desktop');
  const manifestPath = join(dir, 'package.json');
  const lockfile = join(dir, 'pnpm-lock.yaml');
  const history = join(dir, '.dsh-companion');
  const lock = manifestPath + '.lock';
  let busy = false;
  let targets = new Map();
  let checked = 0;

  async function files() {
    if (!(await lstat(dir)).isDirectory()) fail('unsafe-file');
    const manifest = await regular(manifestPath, 2_000_000, true);
    const lock = await regular(lockfile, 20_000_000, true);
    return { manifest, lock };
  }

  async function locked(operation) {
    try { await writeFile(lock, process.pid + '\n', { mode: 0o600, flag: 'wx' }); }
    catch { fail('busy'); }
    try { return await operation(); }
    finally { await unlink(lock); }
  }

  async function snapshots() {
    const stat = await lstat(history).catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (!stat) return [];
    await privateDirectory(history);
    return (await readdir(history)).filter(id => snapshotId.test(id)).sort().reverse();
  }

  async function backup(saved, action, name) {
    await privateDirectory(history);
    const id = Date.now() + '-' + action + '-' + randomUUID() + '.json';
    await atomic(join(history, id), JSON.stringify({ saved, action, name, digest: digest(saved) }));
    return id;
  }

  async function inspect(check = false) {
    const saved = await files();
    const ids = await snapshots();
    let profile;
    try { profile = parse(saved.manifest); } catch { /* A snapshot can repair a broken manifest. */ }
    const state = { revision: digest(saved), cli: !!cli, broken: !profile, rows: [], history: ids.slice(0, 20) };
    if (!profile) return state;
    if (check) {
      try { targets = await versions(); checked = Date.now(); }
      catch { fail('network'); }
    }
    if (Date.now() - checked > 300000) targets.clear();
    const bundles = profile.dsh.profile.bundles;
    const names = new Set([...bundles, ...Object.keys(profile.dependencies)]);
    const runtime = cli ? (await run(['--version']).catch(() => '')).match(/\b\d+\.\d+\.\d+(?:-[\w.-]+)?/)?.[0] : null;
    state.runtime = runtime;
    for (const name of names) {
      if (!community(name) || !Object.hasOwn(profile.dependencies, name)) continue;
      const spec = profile.dependencies[name];
      const enabled = bundles.includes(name);
      let pkg;
      try { pkg = JSON.parse(await regular(join(dir, 'node_modules', name, 'package.json'), 2_000_000)); }
      catch { /* Missing dependencies remain removable. */ }
      if (!enabled && pkg && !pkg.dsh?.bundle) continue;
      const broken = !pkg?.dsh?.bundle || pkg.name !== name || typeof pkg.version !== 'string' || !semver.test(pkg.version);
      // DSH includes prereleases. Only fall back to DSH peer requirements
      // when the package supplies no explicit engines.dsh constraint.
      const ranges = Object.hasOwn(pkg?.engines ?? {}, 'dsh') ? [pkg.engines.dsh]
        : Object.entries(pkg?.peerDependencies ?? {}).filter(([key]) => /^@deepseek-ai\/dsh(?:-|$)/.test(key))
          .map(([,range]) => ['workspace:^','workspace:~','workspace:*'].includes(range) ? runtime : range);
      const supports = requirement => !!runtime && typeof requirement === 'string' && !!requirement.trim() && satisfies(runtime, requirement, { includePrerelease: true });
      const platforms = pkg?.dsh?.bundle?.platforms;
      const compatible = !broken && ranges.every(supports) && (!platforms || (Array.isArray(platforms) && platforms.includes(process.platform)));
      const target = targets.get(name);
      const registry = typeof spec === 'string' && semver.test(spec.replace(/^[~^]/, ''));
      const update = registry && target && !broken && (!target.engines?.dsh || supports(target.engines.dsh)) && compare(target.version, pkg.version) > 0
        ? target.version : null;
      state.rows.push({ name, enabled, broken, compatible, version: broken ? null : pkg.version, update, registry });
    }
    return state;
  }

  async function apply(request) {
    const { action, name, revision, id } = request;
    if (action === 'list' || action === 'check') return inspect(action === 'check');
    if (request.confirm !== true || !['enable','disable','remove','update','rescue','restore'].includes(action)) fail('invalid');
    const before = await inspect();
    if (revision !== before.revision) fail('stale');
    const row = before.rows.find(r => r.name === name);
    if (!['rescue', 'restore'].includes(action) && !row) fail('invalid');
    const packageAction = ['remove','update'].includes(action);
    if (action === 'enable' && (!row.compatible || row.enabled)) fail('incompatible');
    if (action === 'disable' && !row.enabled) fail('invalid');
    if (action === 'update' && (!row.update || request.version !== row.update)) fail('stale');
    if (packageAction && !cli) fail('no-cli');
    let repair = false;
    await locked(async () => {
      const current = await files();
      if (digest(current) !== revision) fail('stale');
      if (action === 'restore') {
        if (!before.history.includes(id)) fail('invalid');
        const record = JSON.parse(await regular(join(history, id), 48_000_000));
        const saved = record.saved;
        if (!saved || record.digest !== digest(saved)) fail('invalid');
        const original = parse(saved.manifest);
        let now;
        try { now = parse(current.manifest); } catch { /* Recover corrupt JSON. */ }
        repair = current.lock !== saved.lock || digest(now?.dependencies ?? null) !== digest(original.dependencies);
        if (repair && (!cli || !saved.lock)) fail('no-repair');
        if (now) await backup(current, action);
        if (repair) await atomic(lockfile, saved.lock);
        await atomic(manifestPath, saved.manifest);
        return;
      }
      const manifest = parse(current.manifest);
      if (packageAction && !current.lock) fail('no-repair');
      const enabled = manifest.dsh.profile.bundles;
      const remove = action === 'rescue' ? before.rows.filter(r => r.enabled).map(r => r.name) : [name];
      if (action === 'rescue' && !remove.length) fail('invalid');
      await backup(current, action, row?.name);
      if (packageAction) return;
      manifest.dsh.profile.bundles = action === 'enable' ? [...enabled, name] : enabled.filter(n => !remove.includes(n));
      await atomic(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    });
    // DSH takes the same lock itself. Never hold it across a CLI invocation.
    const invoke = args => run(['plugin', '--profile', 'desktop', ...args, '--config.ignore-scripts=true']);
    if (packageAction) {
      if (digest(await files()) !== revision) fail('stale');
      await invoke(action === 'update'
        ? ['add', name + '@' + row.update, '--save-exact', '--registry=https://registry.npmjs.org/']
        : ['remove', name]);
    } else if (repair) await invoke(['install', '--frozen-lockfile']);
    const after = await inspect();
    const actual = after.rows.find(p => p.name === name);
    if (after.broken || (action === 'remove' && actual) ||
        (action === 'enable' && !actual?.enabled) || (action === 'disable' && actual?.enabled) ||
        (action === 'rescue' && after.rows.some(r => r.enabled)) ||
        (action === 'update' && (actual?.version !== row.update || actual.enabled !== row.enabled))) fail('verify');
    return after;
  }

  return async request => {
    if (busy) fail('busy');
    busy = true;
    try { return await apply(request); }
    finally { busy = false; }
  };
}
