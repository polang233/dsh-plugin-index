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
    warning: 'Open DSH Desktop once, quit it completely and use its bundled CLI. The npm CLI cannot manage Desktop plugins. Unpinned npm commands use the latest release. Review each line before running it. For Git sources, use Discover.',
    discover: 'Find in Discover', copyName: 'Copy name', cmd: 'Install command', security: 'Static review', checked: 'Package checked',
    unknown: 'DSH range unknown', featured: 'Featured', back: 'Back to starter kits', limit: 'Choose up to 20 plugins.'
  },
  zh: {
    brand: '开放插件市场', title: '大飞鱼助手', intro: '从四套离线精选里挑插件，组合自己的 DSH 装机清单。',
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
    warning: '先启动一次 DSH 桌面版并完全退出，再用桌面版自带的 CLI 运行。npm 版 CLI 无法管理桌面版插件。未指定版本的 npm 命令会安装最新版，执行前请逐条核对。Git 来源请从「发现」安装。',
    discover: '在「发现」中搜索', copyName: '复制包名', cmd: '安装命令', security: '静态审查', checked: '发布包检查',
    unknown: '未声明 DSH 范围', featured: '本期推荐', back: '返回装机精选', limit: '最多选择 20 个插件。'
  }
};
const byId = id => document.getElementById(id);
const { mode } = catalog;
let { plugins, categories } = catalog;
const local = window.localCompanion === true;
let daily = [], loading = local, view = 0;
const installed = new Map();
const connection = {market: new Map()};
const tr = (en, zh) => chinese() ? zh : en;
const views = () => chinese() ? ['发现', '已安装', '装机方案', '诊断恢复'] : ['Discover', 'Installed', 'Setups', 'Recovery'];
const chinese = () => language === 'zh';
const chosen = new Map();
const online = mode !== 'offline';
const batch = 24;
const dailyBatch = 9;
const pageSize = () => group === -1 ? dailyBatch : batch;
let language, text, group = 0, visible = batch, matches = [];
const localized = field => field?.[language] || field?.en || '';
const titleOf = item => localized(item.title) || item.name;
const command = item => item.install ? 'dsh plugin --profile desktop add ' + item.install : '# ' + text.discover + ' · ' + item.name;

function output(message, value) {
  document.querySelector('.plan').hidden = false;
  byId('export').hidden = false;
  byId('notice').textContent = message;
  byId('output').value = value;
  byId('output').select();
  byId('output').scrollIntoView?.({block:'nearest'});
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
    const button = action(titleOf(item) + ' ×', () => { toggle(item); if (view === 2) render(); });
    button.setAttribute('aria-label', text.remove + ' ' + titleOf(item));
    return button;
  }));
  byId('add-group').hidden = group <= 0 || !matches.length;
  document.querySelector('.plan').hidden = !chosen.size && group <= 0 && !byId('query').value.trim();
  if (local) {
    document.querySelector('.plan').hidden = view !== 2;
    byId('dock').hidden = view !== 0 || !chosen.size;
    byId('dock').textContent = text.list + '  ·  ' + chosen.size + tr('   View →', '   查看方案 →');
    byId('share').disabled = !chosen.size;
    byId('save').disabled = loading;
    byId('ask').disabled = !chosen.size;
  }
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

function addMetrics(container, item) {
  const metrics = [
    ['★', item.stars, 'GitHub Stars'],
    ['↓', item.downloads, tr('npm downloads · 30 days', '近 30 天 npm 下载量')],
    ['♥', item.likes, tr('Market likes', '市场点赞')]
  ];
  for (const [icon, count, label] of metrics) {
    if (!Number.isSafeInteger(count) || count < 0) continue;
    const metric = document.createElement('span');
    metric.className = 'metric';
    metric.title = label;
    metric.setAttribute('aria-label', label + ' ' + count);
    metric.textContent = icon + ' ' + count.toLocaleString(language) + (icon === '↓' ? tr(' / 30d', ' / 30天') : '');
    container.append(metric);
  }
}

function render(append = false) {
  const terms = byId('query').value.trim().toLowerCase().split(/\s+/);
  const category = byId('category').value;
  byId('section-title').textContent = group === -1 ? text.today : group === -2 ? tr('Most liked','热门榜') :
    group === -3 ? tr('New arrivals','新上架') : group ? text.groups[group] : view === 2 ? text.list : tr('All plugins','全部插件');
  const source = group === -1 ? daily : view === 2 && !group ? [...chosen.values()] : plugins;
  const scope = byId('scope').value;
  matches = source.filter(item => {
    if ((group > 0 && item.group !== group) || (category && category !== item.category)) return false;
    if (scope === 'review' && !item.review || scope === 'fits' && !item.fits || scope === 'fresh' && installed.has(item.name)) return false;
    if (group === -3 && !item.added || group === -2 && !item.likes) return false;
    const haystack = [item.name, ...Object.values(item.title), ...Object.values(item.description)].join(' ').toLowerCase();
    return terms.every(word => haystack.includes(word));
  });
  if (group === -2) matches.sort((a,b) => b.likes - a.likes);
  if (group === -3) matches.sort((a,b) => b.added - a.added);
  byId('empty').textContent = view === 2 && !group ? tr('Choose a kit or add plugins in Discover.', '选择上方精选套装，或从发现页加入插件。') : text.empty;
  const list = byId('plugins');
  if (!append) list.replaceChildren();
  for (const item of matches.slice(list.children.length, visible)) {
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
    const row = installed.get(item.name);
    entry.querySelector('.summary').textContent = localized(item.description);
    const tags = [
      localized(categories[item.category]), item.version && 'v' + item.version,
      item.rank && text.featured + ' #' + item.rank,
      item.review === 'package' ? text.checked : item.review === 'static-security' ? text.security : '',
      group === -3 && new Date(item.added).toISOString().slice(0,10),
      item.fits === false && tr('DSH mismatch','版本不符'),
      row && (row.update ? tr('Update → ','可更新 → ') + row.update : row.enabled ? views()[1] : tr('Disabled','已停用'))
    ];
    for (const value of tags.filter(Boolean)) {
      const tag = document.createElement('span');
      tag.textContent = value;
      entry.querySelector('small').append(tag);
    }
    addMetrics(entry.querySelector('small'), item);
    entry.querySelector('p').textContent = localized(item.description) + ' · ' + (item.dsh ? 'DSH ' + item.dsh : text.unknown);
    entry.querySelector('label span').textContent = text.url;
    entry.querySelector('input').value = 'https://dshopen.org/' + (language === 'zh' ? 'zh/' : '') + 'plugins/' + item.name + '/';
    const choose = entry.querySelector('.choose');
    choose.dataset.name = item.name;
    choose.onclick = () => { toggle(item); if (view === 2 && !group) render(); };
    if (row && view === 0) {
      const manage = action(tr('Manage','管理'), () => switchView(1, item.name));
      choose.before(manage);
      manage.className = 'manage-row';
      choose.hidden = true;
    }
    const address = entry.querySelector('input').value;
    const link = document.createElement('a');
    link.href = address;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = tr('Details ↗','详情 ↗');
    entry.querySelector('.actions').append(link, action(tr('Copy link','复制链接'), () => copy(address)));
    entry.querySelector('.actions').append(action(text.copyName, () => copy(item.name)),
      action(item.install ? text.cmd : text.discover, () => {
        output(text.warning, command(item));
        byId('export').scrollIntoView({ block: 'nearest' });
      }));
    list.append(entry);
  }
  const shown = list.children.length;
  byId('count').textContent = loading && group === -1 ? '…' :
    group === -1 ? shown + ' / ' + matches.length : matches.length + ' / ' + source.length;
  const next = Math.min(pageSize(), matches.length - shown);
  byId('more').textContent = group === -1 && next > 0 ? tr('Load ' + next + ' more picks', '再加载 ' + next + ' 条推荐') : text.more;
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
  byId('website').textContent = text.brand + ' ↗';
  byId('website').href = 'https://dshopen.org/' + (chinese() ? 'zh/' : '');
  byId('submit').textContent = tr('Submit a plugin ↗', '提交插件 ↗');
  byId('project').querySelector('span').textContent = tr('Star on GitHub', '去 GitHub 点 Star');
  byId('privacy').textContent = local ? tr(
    'Search and setup lists stay local. We fetch public picks, icons, stats and updates. No usage tracking.',
    '搜索和装机清单留在本机，不采集使用行为。联网获取公开推荐、图标、统计和更新信息。'
  ) : '';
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
    const button = action(label, () => { group = index; visible = pageSize(); render(); });
    button.value = index;
    return button;
  });
  if (local) {
    byId('tabs').hidden = false;
    byId('tabs').replaceChildren(...views().map((title, i) => {
      const button = action(title, () => switchView(i));
      button.setAttribute('aria-pressed', String(view === i));
      return button;
    }));
    byId('manager').hidden = true;
    byId('market').hidden = true;
    byId('brand').hidden = true;
    byId('transfer').hidden = view !== 2;
    byId('filters').hidden = view !== 0;
    byId('scope').setAttribute('aria-label', tr('Filter', '筛选'));
    byId('scope').replaceChildren(...['', 'review', 'fits', 'fresh'].map((key,i) => {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = (chinese() ? ['全部状态','已审查','符合 DSH 版本','未安装'] : ['All states','Reviewed','DSH version fits','Not installed'])[i];
      return option;
    }));
    byId('reset').textContent = tr('Reset','重置');
    byId('save').textContent = tr('Save locally','保存到本机');
    byId('share').textContent = tr('Export names','导出包名');
    byId('import').textContent = tr('Import','导入方案');
    byId('names').placeholder = tr('One package per line','每行一个包名');
    byId('apply').textContent = tr('Merge into setup','合并到清单');
    if (view === 2) buttons[0].textContent = text.list;
    else {
      buttons.splice(1);
      for (const [index, title] of [[-3,tr('New','新上架')],[-2,tr('Popular','热门榜')]]) {
        if (!plugins.some(item => index === -3 ? item.added : item.likes)) continue;
        const button = action(title, () => { group = index; visible = pageSize(); render(); });
        button.value = index;
        buttons.unshift(button);
      }

    }
  }
  if ((daily.length || loading) && view === 0) {
    const today = action(text.today, () => {
      group = -1; visible = pageSize(); byId('query').value = ''; byId('category').selectedIndex = 0; render();
    });
    today.value = -1;
    buttons.unshift(today);
  }
  if (local) {
    byId('reset').hidden = view !== 0;
    buttons.push(byId('reset'));
  }
  byId('groups').replaceChildren(...buttons);
  render();
}

byId('query').oninput = byId('category').onchange = () => {
  if (group === -1) group = 0;
  visible = pageSize();
  render();
};
byId('clear').onclick = () => { chosen.clear(); render(); };
byId('more').onclick = () => { visible += pageSize(); render(true); };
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
connection.access = access;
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
  byId('status').textContent = chinese() ? '本机服务不可用，请重新启用大飞鱼助手。' : 'Local service unavailable. Re-enable DSH Companion.';
}

async function call(action, fields = {}) {
  const res = await fetch(new URL('/api', location.href), {
    method: 'POST', credentials: 'omit', redirect: 'error',
    headers: { 'content-type': 'application/json', 'x-companion': access },
    body: JSON.stringify({ action, ...fields })
  });
  if (!res.ok) throw Error();
  return res.json();
}

function switchView(index, name = '') {
  view = index;
  const manage = index === 1 || index === 3;
  byId('browse').hidden = manage;
  byId('management').hidden = !manage;
  byId('query').value = '';
  byId('category').selectedIndex = 0;
  byId('scope').selectedIndex = 0;
  document.querySelector('.search').hidden = index === 2;
  document.querySelector('.guide').hidden = index !== 2;
  byId('source-note').hidden = index !== 0;
  group = !index && (daily.length || loading) ? -1 : 0;
  visible = pageSize();
  const status = byId('intro').textContent;
  update({lang: language, refresh: true});
  byId('intro').textContent = status;
  if (manage) connection.open(index === 3, name);
  window.scrollTo?.(0,0);
}

let currentState;
function profileChanged(state, input = {}) {
  currentState = state;
  installed.clear();
  for (const row of state?.rows || []) installed.set(row.name, row);
  if (input.action === 'check') connection.checked = true;
  const updates = [...installed.values()].filter(row => row.update).length;
  if (!installed.size) connection.checked = true;
  byId('intro').textContent = !state ? tr('Start DSH Desktop to connect','请先启动一次 DSH 桌面版') :
    state.broken ? tr('Profile damaged · Open Recovery','清单损坏 · 请前往诊断恢复') :
    ['DSH ' + (state.runtime || 'Desktop'), installed.size + tr(' installed',' 个已安装'),
      connection.checked ? updates + tr(' updates',' 个可更新') : tr('Updates unchecked','更新待检查')].join('  ·  ');
  byId('intro').classList.toggle('connected', !!state && !state.broken);
  if (input.confirm) daily = daily.filter(item => !installed.has(item.name));
  if (view === 0 && !loading && input.action && !byId('plugins').querySelector('details[open]') && byId('export').hidden) render();
}

async function loadHome() {
  document.body.classList.add('desktop');
  window.mountManager(connection, profileChanged);
  for (const link of document.querySelectorAll('footer a')) {
    link.onclick = async event => {
      event.preventDefault();
      const fallback = byId('link-fallback');
      fallback.hidden = true;
      try { await call('openProject', { url: link.href }); }
      catch {
        fallback.value = link.href;
        fallback.hidden = false;
        fallback.select();
      }
    };
  }
  document.querySelector('.search').append(byId('scope'));
  switchView(0);
  byId('dock').onclick = () => switchView(2);
  byId('scope').onchange = () => { visible = pageSize(); render(); };
  byId('reset').onclick = () => switchView(0);
  byId('save').onclick = async () => {
    try {
      await call('plan', { names: [...chosen.keys()] });
      byId('status').textContent = tr('Saved locally','已保存，下次打开自动载入');
    } catch { byId('status').textContent = tr('Save failed','保存失败'); }
  };
  byId('share').onclick = () => output(tr('Package names','每行一个包名'), [...chosen.keys()].join('\n'));
  byId('import').onclick = () => { byId('paste').hidden = !byId('paste').hidden; };
  byId('apply').onclick = () => {
    const names = byId('names').value.trim().split(/\s+/);
    if (names.some(name => !connection.market.has(name))) {
      byId('status').textContent = tr('Unknown package. Check names.','有包名不在当前目录，请核对后重试。');
      return;
    }
    if (new Set([...chosen.keys(), ...names]).size > 20) { byId('status').textContent = text.limit; return; }
    for (const name of names) chosen.set(name, connection.market.get(name));
    byId('paste').hidden = true;
    byId('names').value = '';
    group = 0;
    render();
  };
  const saved = call('plan').catch(() => []);
  const initial = await call('list').catch(() => null);
  profileChanged(initial);
  connection.sync(initial);
  const {market} = await call('today').catch(() => ({}));
  if (market?.plugins?.length) {
    const groups = new Map(catalog.plugins.map(p => [p.name, p.group]));
    plugins = market.plugins.map(p => ({ ...p, group: groups.get(p.name) ?? 0 }));
    categories = market.categories;
  }
  connection.market = new Map(plugins.map(item => [item.name, item]));
  daily = (market?.daily || []).map(name => connection.market.get(name)).filter(Boolean);
  const names = await saved;
  for (const name of names) {
    const item = connection.market.get(name);
    if (item && chosen.size < 20) chosen.set(name, item);
  }
  loading = false;
  if (!daily.length && group === -1) { group = 0; visible = batch; }
  const category = byId('category').value;
  const scope = byId('scope').value;
  update({ lang: language, refresh: true });
  if (category || scope) {
    byId('category').value = category;
    byId('scope').value = scope;
    render();
  }
  profileChanged(currentState);
  connection.sync(currentState);
  byId('source-note').textContent = market ? market.day + (market.cached ? tr(' · cached',' · 缓存') : '') : tr('Offline kits','市场暂不可用 · 离线精选');
  if (!currentState && !market) unavailable();
  if (currentState && !currentState.broken && market && view === 0 && installed.size) connection.check();
}

if (window.magpie) {
  magpie.onTheme(update);
  connect().catch(unavailable);
} else if (local) {
  byId('source-note').textContent = chinese() ? '正在同步市场…' : 'Loading market…';
  loadHome().catch(unavailable);
}
