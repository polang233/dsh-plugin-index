const words = {
  en: {
    brand: 'Open Plugin Market', title: 'DSH Companion', intro: 'Build your DeepSeek Harness setup from four offline kits.',
    market: 'Browse the full market ↗', published: 'Browse the current catalog and make a desktop setup list.',
    preview: 'Local preview from source listings. Check current availability and versions before installing.',
    today: 'Today’s picks', setup: 'Install plugins in DSH', step: 'Enable custom plugin markets in DSH experimental plugins. In Discover, add this index and search the exact package name.',
    live: 'Ask a connected agent to check versions with get_dsh_plugin or search the market with search_dsh_plugins.',
    query: 'Search names or features', categories: 'All categories', groups: ['All', 'Essentials', 'Migration', 'Research', 'Creative'],
    empty: 'No matches. Try a shorter keyword or clear the filters.', url: 'Plugin page', more: 'Show more',
    copy: 'Copy', copied: 'Copied', manual: 'Select the text and copy it manually.', add: 'Add', remove: 'Remove',
    list: 'Setup list', kit: 'Add this kit', clear: 'Clear', ask: 'Ask an agent', commands: 'Review commands',
    check: 'Check each package with get_dsh_plugin. Compare current versions, DSH requirements and review scope. Flag conflicts. Do not install anything.',
    search: 'Use search_dsh_plugins to compare DSH plugins for', prompt: 'Copy this prompt into your agent.',
    warning: 'Desktop only. Unpinned npm commands use the latest release. Review each line before running it. For Git sources, use Discover.',
    discover: 'Find in Discover', copyName: 'Copy name', cmd: 'Install command', security: 'Static review', checked: 'Package checked',
    unknown: 'DSH range unknown', featured: 'Featured', back: 'Back to starter kits', limit: 'Choose up to 20 plugins.'
  },
  zh: {
    brand: '开放插件市场', title: '大肥鱼助手', intro: '从四套离线精选里挑插件，组合自己的 DSH 装机清单。',
    market: '浏览完整市场 ↗', published: '按分类和版本挑选插件，组合自己的 DSH 装机清单。',
    preview: '本地预览取自收录配置，可用性与版本请以线上详情页为准。',
    today: '今日推荐', setup: '如何在 DSH 中安装插件', step: '在 DSH「插件 → 实验性插件」开启自定义插件市场，去「发现」添加下方索引源，按包名搜索安装。',
    live: '接入工具后，让 Agent 用 get_dsh_plugin 核对具体版本，或用 search_dsh_plugins 搜索完整市场。',
    query: '搜索插件、包名或用途', categories: '全部分类', groups: ['全部', '装机必备', '迁移协作', '文献研究', '创意与桌面'],
    empty: '没有匹配项，试试更短的关键词或清除筛选。', url: '插件详情地址', more: '显示更多',
    copy: '复制', copied: '已复制', manual: '请选中文字后手动复制。', add: '加入', remove: '移除',
    list: '装机清单', kit: '加入这套', clear: '清空', ask: '请 Agent 核对', commands: '查看安装命令',
    check: '请用 get_dsh_plugin 逐一核对以下插件的当前版本、DSH 兼容范围与审查范围，提醒可能的冲突。先不要安装。',
    search: '请用 search_dsh_plugins 查找并比较符合以下需求的 DSH 插件', prompt: '把下面的提问复制给你的 Agent。',
    warning: '适用于桌面版。未指定版本的 npm 命令会安装最新版，执行前请逐条核对。Git 来源请从「发现」安装。',
    discover: '在「发现」中搜索', copyName: '复制包名', cmd: '安装命令', security: '静态审查', checked: '发布包检查',
    unknown: '未声明 DSH 范围', featured: '本期推荐', back: '返回装机精选', limit: '最多选择 20 个插件。'
  }
};
const byId = id => document.getElementById(id);
const { mode } = catalog;
let { plugins, categories } = catalog;
const local = window.localCompanion === true;
let daily = [], loading = local;
const chinese = () => language === 'zh';
const chosen = new Map();
const online = mode !== 'offline';
const batch = 24;
let language, text, group = 0, visible = batch, matches = [];
const localized = field => field?.[language] || field?.en || '';
const titleOf = item => localized(item.title) || item.name;
const command = item => item.install ? 'dsh plugin --profile desktop add ' + item.install : '# ' + text.discover + ' · ' + item.name;

function output(message, value) {
  byId('export').hidden = false;
  byId('notice').textContent = message;
  byId('output').value = value;
  byId('output').select();
}

async function copy(value, field) {
  try {
    if (window.magpie?.copy) await window.magpie.copy(value);
    else await navigator.clipboard.writeText(value);
    byId('status').textContent = text.copied;
  } catch {
    if (field) field.select();
    else output(text.manual, value);
    byId('status').textContent = text.manual;
  }
}

function action(label, fn) {
  const button = document.createElement('button');
  button.textContent = label;
  button.onclick = fn;
  return button;
}

function syncList() {
  byId('export').hidden = true;
  byId('status').textContent = '';
  byId('selected').textContent = text.list + ' · ' + chosen.size;
  byId('chosen').replaceChildren(...Array.from(chosen.values(), item => {
    const button = action(titleOf(item) + ' ×', () => toggle(item));
    button.setAttribute('aria-label', text.remove + ' ' + titleOf(item));
    return button;
  }));
  byId('add-group').hidden = group <= 0 || !matches.length;
  document.querySelector('.plan').hidden = !chosen.size && group <= 0 && !byId('query').value.trim();
  byId('clear').hidden = !chosen.size;
  byId('commands').hidden = !chosen.size;
  byId('ask').disabled = !chosen.size && !byId('query').value.trim();
  for (const button of document.querySelectorAll('.choose')) {
    const on = chosen.has(button.dataset.name);
    button.textContent = on ? text.remove : text.add;
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', button.textContent + ' ' + button.dataset.name);
  }
}

function toggle(item) {
  if (chosen.has(item.name)) chosen.delete(item.name);
  else if (chosen.size < 20) chosen.set(item.name, item);
  else { byId('status').textContent = text.limit; return; }
  syncList();
}

function render() {
  const terms = byId('query').value.trim().toLowerCase().split(/\s+/);
  const category = byId('category').value;
  byId('section-title').textContent = group === -1 ? text.today : group ? text.groups[group] : (chinese() ? '全部插件' : 'All plugins');
  const source = group === -1 ? daily : plugins;
  matches = source.filter(item => {
    if ((group > 0 && item.group !== group) || (category && category !== item.category)) return false;
    const haystack = [item.name, ...Object.values(item.title), ...Object.values(item.description)].join(' ').toLowerCase();
    return terms.every(word => haystack.includes(word));
  });
  const list = byId('plugins');
  list.replaceChildren();
  for (const item of matches.slice(0, visible)) {
    const entry = byId('entry').content.firstElementChild.cloneNode(true);
    const title = titleOf(item);
    entry.dataset.group = item.group;
    const logo = entry.querySelector('.stamp img');
    const fallback = document.querySelector('header img').src;
    if (item.icon) {
      const placeholder = logo.cloneNode(false);
      placeholder.src = fallback;
      placeholder.className = 'loading-icon';
      logo.before(placeholder);
      logo.onload = () => placeholder.remove();
      logo.onerror = () => logo.remove();
    }
    logo.src = item.icon || fallback;
    entry.querySelector('strong').textContent = title;
    entry.querySelector('code').textContent = item.name;
    entry.querySelector('code').hidden = title === item.name;
    entry.querySelector('small').textContent = [
      localized(categories[item.category]), item.version && 'v' + item.version,
      item.rank && text.featured + ' #' + item.rank,
      item.review === 'package' ? text.checked : item.review === 'static-security' ? text.security : '',
      (mode === 'published' || daily.length > 0) && (item.dsh ? 'DSH ' + item.dsh : text.unknown)
    ].filter(Boolean).join(' · ');
    entry.querySelector('p').textContent = localized(item.description);
    entry.querySelector('label span').textContent = text.url;
    entry.querySelector('input').value = 'https://dshopen.org/' + (language === 'zh' ? 'zh/' : '') + 'plugins/' + item.name + '/';
    const choose = entry.querySelector('.choose');
    choose.dataset.name = item.name;
    choose.onclick = () => toggle(item);
    entry.querySelector('.actions').append(action(text.copyName, () => copy(item.name)),
      action(item.install ? text.cmd : text.discover, () => {
        output(text.warning, command(item));
        byId('export').scrollIntoView({ block: 'nearest' });
      }));
    list.append(entry);
  }
  byId('count').textContent = loading && group === -1 ? '…' : matches.length + ' / ' + source.length;
  byId('empty').hidden = loading || matches.length !== 0;
  byId('more').hidden = visible >= matches.length;
  for (const button of byId('groups').children) button.setAttribute('aria-pressed', button.value === String(group));
  syncList();
}

function update(theme) {
  const lang = theme.lang?.startsWith('zh') ? 'zh' : 'en';
  if (lang === language && !theme.refresh) return;
  language = lang;
  text = words[lang];
  document.documentElement.lang = language;
  for (const id of ['brand', 'title', 'setup', 'step', 'live', 'ask', 'commands', 'clear', 'more', 'empty']) byId(id).textContent = text[id];
  byId('intro').textContent = online ? text[mode] : text.intro;
  const manager = byId('manager');
  manager.hidden = !local && !manager.dataset.preview;
  manager.textContent = lang === 'zh' ? '本机插件管理' : 'Manage local plugins';
  manager.onclick = async () => {
    if (manager.dataset.preview) { location.href = new URL(manager.dataset.preview + '#' + lang, document.baseURI).href; return; }
    if (local) location.href = new URL('manage', location.href).href;
  };
  byId('market').textContent = online ? text.back : text.market;
  if (local) {
    byId('market').hidden = true;
    byId('intro').textContent = chinese() ? '正在读取本机 DSH…' : 'Reading the local DSH profile…';
  } else if (!online) byId('market').hash = lang;
  else {
    byId('market').hidden = mode !== 'preview' && window.parent === window;
    byId('market').href = mode === 'preview' ? (window.magpie ? 'index.html' : '../companion-preview.html') : '#';
    if (mode !== 'preview') byId('market').onclick = event => { event.preventDefault(); history.back(); };
  }
  byId('add-group').textContent = text.kit;
  byId('copy-index').textContent = byId('copy-output').textContent = text.copy;
  byId('query').placeholder = text.query;
  byId('query').setAttribute('aria-label', text.query);
  byId('category').setAttribute('aria-label', text.categories);
  const ids = [...new Set(plugins.map(p => p.category).filter(Boolean))];
  byId('category').replaceChildren(...['', ...ids].map(id => {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = id ? localized(categories[id]) || id : text.categories;
    return option;
  }));
  const buttons = text.groups.map((label, index) => {
    const button = action(label, () => { group = index; visible = batch; render(); });
    button.value = index;
    return button;
  });
  if (daily.length || loading) {
    const today = action(text.today, () => {
      group = -1; visible = batch; byId('query').value = ''; byId('category').selectedIndex = 0; render();
    });
    today.value = -1;
    buttons.unshift(today);
  }
  byId('groups').replaceChildren(...buttons);
  render();
}

byId('query').oninput = byId('category').onchange = () => {
  if (group === -1) group = 0;
  visible = batch;
  render();
};
byId('clear').onclick = () => { chosen.clear(); syncList(); };
byId('more').onclick = () => { visible += batch; render(); };
byId('add-group').onclick = () => {
  if (new Set([...chosen.keys(), ...matches.map(item => item.name)]).size > 20) {
    byId('status').textContent = text.limit;
    return;
  }
  for (const item of matches) chosen.set(item.name, item);
  syncList();
};
byId('commands').onclick = () => output(text.warning, Array.from(chosen.values(), command).join('\n'));
byId('ask').onclick = () => output(text.prompt, chosen.size
  ? text.check + '\n' + [...chosen.keys()].join('\n')
  : text.search + '\n' + byId('query').value.trim());
for (const name of ['index', 'output']) {
  const field = byId(name === 'index' ? 'address' : 'output');
  field.onclick = () => field.select();
  byId('copy-' + name).onclick = () => copy(field.value, field);
}
const access = document.documentElement.dataset.session;
const requested = access ? document.documentElement.lang : window.location?.hash?.slice(1);
delete document.documentElement.dataset.session;
if (local) {
  group = -1;
  if (!access) document.documentElement.dataset.theme = 'dark';
}
update(window.magpie?.theme ?? { lang: ['zh', 'en'].includes(requested) ? requested : navigator.language });

async function connect() {
  const theme = await magpie.ready;
  update(theme);
  if (magpie.service || online) return;
  const opts = await magpie.options.get();
  const port = Number(opts?.managerPort ?? 37481);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error();
  window.startCompanion = ticket => {
    if (!/^[0-9a-f]{64}$/.test(ticket)) return;
    const path = ['session', ticket, language, theme.dark ? 'dark' : 'light', 'home'].join('/');
    location.replace('http://127.0.0.1:' + port + '/' + path);
  };
  const launch = document.createElement('script');
  launch.src = '.local/launch-' + port + '.js?v=' + Date.now();
  launch.onerror = unavailable;
  document.head.append(launch);
}

function unavailable() {
  byId('status').textContent = chinese() ? '本机服务不可用，请重新启用大肥鱼助手。' : 'Local service unavailable. Re-enable DSH Companion.';
}

async function loadHome() {
  const call = async action => {
    const res = await fetch(new URL('/api', location.href), {
      method: 'POST', credentials: 'omit', redirect: 'error',
      headers: { 'content-type': 'application/json', 'x-companion': access },
      body: JSON.stringify({ action })
    });
    if (!res.ok) throw Error();
    return res.json();
  };
  let status, market;
  try {
    status = await call('summary');
    byId('intro').textContent = describeStatus(status);
    ({ market } = await call('today'));
  } catch { /* Keep offline kits and the management entry available. */ }
  loading = false;
  if (market?.plugins?.length) {
    const groups = new Map(catalog.plugins.map(p => [p.name, p.group]));
    plugins = market.plugins.map(p => ({ ...p, group: groups.get(p.name) ?? 0 }));
    categories = market.categories;
    const lookup = new Map(plugins.map(p => [p.name, p]));
    daily = market.daily.map(name => lookup.get(name)).filter(Boolean);
  }
  if (!daily.length && group === -1) group = 0;
  const category = byId('category').value;
  update({ lang: language, refresh: true });
  if (category) { byId('category').value = category; render(); }
  byId('intro').textContent = status === undefined ? (chinese() ? '本机连接已断开，请重新打开大肥鱼助手。' : 'Reopen DSH Companion to reconnect.') : describeStatus(status);
  byId('source-note').textContent = market ? market.day + (market.cached ? (chinese() ? ' · 缓存' : ' · cached') : '') : (chinese() ? '市场暂不可用，显示离线精选' : 'Market unavailable · offline kits');
  byId('market').hidden = !market;
  byId('market').textContent = chinese() ? '浏览全部插件' : 'Browse all plugins';
  byId('market').href = '#';
  byId('market').onclick = event => { event.preventDefault(); group = 0; visible = batch; render(); };
  if (!status && !market) unavailable();
}

function describeStatus(status) {
  if (!status) return chinese() ? '未找到桌面配置，请先启动一次 DSH。' : 'No desktop profile. Start DSH once.';
  return ['DSH ' + (status.runtime || 'Desktop'), status.installed + (chinese() ? ' 个已安装' : ' installed'),
    status.enabled + (chinese() ? ' 个已启用' : ' enabled')].join('  ·  ');
}

if (window.magpie) {
  magpie.onTheme(update);
  connect().catch(unavailable);
} else if (local) {
  byId('source-note').textContent = chinese() ? '正在同步市场…' : 'Loading market…';
  loadHome().catch(unavailable);
}
