const embedded = typeof connection !== 'undefined';
const nonce = document.currentScript?.nonce;
const preview = nonce === 'preview';
const access = embedded ? connection.access : document.documentElement.dataset.session;
const lang = access ? document.documentElement.lang : location.hash.slice(1);
delete document.documentElement.dataset.session;
const zh = (lang || navigator.language).startsWith('zh');
const t = (en, cn) => zh ? cn : en;
document.documentElement.lang = t('en', 'zh-CN');
const el = id => document.getElementById(id);
const labels = {
  heading: t('Local plugin manager', '本机插件管理'),
  mode: preview ? t('Interactive demo. All changes stay in memory. Reload to reset.', '交互演示 · 以下为模拟插件，所有操作仅在内存生效，刷新即可重置。')
    : t('Local DSH Desktop only. Quit DSH before changes and reopen it afterwards.', '仅管理本机 DSH 桌面版。操作前请完全退出 DSH，完成后重新启动。'),
  refresh: t('Refresh', '刷新'), check: t('Check updates', '检查更新'), rescue: t('Disable all third-party plugins', '停用全部第三方插件'),
  historyTitle: t('Recovery', '故障恢复'), restoreHint: t('Restore the desktop manifest and lockfile. Reinstall dependencies if needed. Conversations and plugin data stay untouched.', '恢复桌面版插件清单和锁文件，必要时重新安装依赖。不恢复对话、插件数据或自定义补丁。'),
  restore: t('Restore', '恢复'), enable: t('Enable', '启用'), disable: t('Disable', '停用'), update: t('Update', '更新'), remove: t('Uninstall', '卸载'),
  ack: t('I have fully quit DSH Desktop.', '我已完全退出 DSH 桌面版。'), cancel: t('Cancel', '取消'), confirm: t('Confirm change', '确认操作')
};
const errors = {
  busy: t('Profile is busy. Wait for DSH to finish.', '配置正在使用，请等待 DSH 操作结束。'),
  stale: t('The profile or update changed. Refresh and try again.', '配置或目标版本已变化，请刷新后重新检查。'),
  profile: t('Cannot read the desktop profile. Initialize DSH Desktop first.', '无法读取桌面配置，请先启动一次 DSH 桌面版完成初始化。'),
  locked: t('Open DSH Companion in Magpie Desktop to connect.', '请从 Magpie 桌面版打开大肥鱼助手，自动连接本机 DSH。'),
  network: t('Market unavailable. Offline recovery still works.', '无法获取市场版本，仍可离线停用插件。'),
  'unsafe-file': t('Unsafe file, size or permissions. No change made.', '文件类型、大小或权限异常，已阻止操作。'),
  'no-repair': t('Recovery needs the DSH CLI and a lockfile.', '恢复依赖需要 DSH CLI 和锁文件。'),
  'no-cli': t('DSH CLI unavailable. Check your installation.', '未找到 DSH CLI，请检查安装。'),
  incompatible: t('Cannot confirm compatibility.', '无法确认兼容性。'),
  cli: t('DSH command failed. Refresh and review recovery snapshots.', 'DSH 命令失败，请刷新并检查恢复快照。'),
  verify: t('Result could not be verified. Check snapshots.', '未能核实结果，请检查快照。')
};
for (const [id, label] of Object.entries(labels)) if (el(id)) el(id).textContent = label;
el('filter').placeholder = t('Filter by package', '按包名筛选');
for (const id of ['filter']) el(id).setAttribute('aria-label', el(id).placeholder);
if (!embedded) {
  el('back').setAttribute('aria-label', t('Back', '返回'));
  el('back').onclick = () => preview ? history.back() : location.replace(new URL('home', location.href).href);

}
let state, pending, busy, recovery = false, selection = 0;
const filters = [
  [t('All','全部'), () => true],
  [t('Updates','可更新'), row => row.update],
  [t('Disabled','已停用'), row => !row.enabled],
  [t('Issues','需检查'), row => row.broken || !row.compatible]
];
const show = message => { el('message').textContent = message; };
function button(label, click, disabled = false) {
  const node = document.createElement('button');
  node.textContent = label;
  node.onclick = click;
  node.disabled = disabled;
  return node;
}

function ask(action, row, id) {
  pending = { action, name: row?.name, version: row?.update, id, revision: state.revision, confirm: true };
  el('workspace').hidden = true;
  el('confirmation').hidden = false;
  el('operation').textContent = labels[action];
  el('warning').textContent = action === 'restore'
    ? t('Replace current plugin settings with the selected snapshot. Reinstalling locked dependencies may need the network.', '将用所选快照覆盖当前插件清单。重新安装锁定的依赖可能需要联网。')
    : t('A recovery snapshot is created first. Changes take effect at the next start.', '操作前会保存恢复快照，重新启动 DSH 后生效。');
  el('subject').textContent = id ? date(id) : row ? row.name + (action === 'update' ? '  ' + row.version + ' → ' + row.update : '')
    : state.rows.filter(r => r.enabled).map(r => r.name).join('\n');
  el('quit').checked = preview;
  el('ack').parentElement.hidden = preview;
  el('confirm').disabled = !preview;
  show('');
  el('cancel').focus();
}
const date = id => {
  const [when, action] = id.split('-');
  const stamp = new Date(Number(when)).toLocaleString();
  return labels[action] ? stamp + ' · ' + t('Before ' + labels[action], labels[action] + '前') : stamp;
};
function render() {
  el('workspace').hidden = false;
  if (embedded) {
    for (const id of ['rows', 'filter', 'states', 'check']) el(id).hidden = recovery;
    for (const id of ['health', 'rescue', 'snapshots', 'historyTitle', 'restoreHint']) el(id).hidden = !recovery;
    el('states').replaceChildren(...filters.map(([label, accepts], i) => {
      const choice = button(label + ' · ' + state.rows.filter(accepts).length, () => { selection = i; render(); });
      choice.setAttribute('aria-pressed', String(selection === i));
      return choice;
    }));
    const health = el('health');
    health.replaceChildren();
    const issues = state.rows.filter(filters[3][1]);
    const lines = [
      state.broken ? t('Damaged profile', '桌面清单损坏') : t('Readable profile','桌面清单可读取'),
      state.cli ? (state.runtime ? 'DSH ' + state.runtime : t('Unknown runtime','无法识别 DSH 版本')) : errors['no-cli'],
      ...issues.map(row => row.name + ' · ' + (row.broken ? t('Missing or invalid', '文件缺失或异常') : errors.incompatible))
    ];
    if (!issues.length && !state.broken) lines.push(t('No plugin issues detected', '未发现插件文件或兼容性异常'));
    for (const line of lines) {
      const message = document.createElement('p');
      message.textContent = line;
      health.append(message);
    }
  }
  const active = state.rows.filter(row => row.enabled).length;
  el('stats').textContent = state.broken ? t('Profile damaged. Select a recovery snapshot.', '清单损坏，请选择恢复快照。') :
    [state.runtime && 'DSH ' + state.runtime, state.rows.length + t(' plugins', ' 个插件'), active + t(' enabled', ' 个启用'),
      (!embedded || connection.checked) && state.rows.filter(row => row.update).length + t(' updates found', ' 个已发现的更新'), !state.cli && errors['no-cli']].filter(Boolean).join(' · ');
  el('rescue').disabled = !active;
  el('check').disabled = state.broken;
  const rows = el('rows');
  rows.replaceChildren();
  for (const row of state.rows) {
    if (!filters[selection][1](row) || !row.name.includes(el('filter').value.trim().toLowerCase())) continue;
    const item = document.createElement('article');
    const info = document.createElement('div');
    const dot = document.createElement('i');
    dot.className = row.broken ? 'bad' : row.enabled ? 'on' : '';
    const name = document.createElement('strong');
    name.textContent = row.name;
    const meta = document.createElement('span');
    meta.textContent = [row.version, row.enabled ? t('Enabled','已启用') : t('Disabled','已停用'),
      row.broken ? t('Missing or invalid', '缺失或异常') : !row.compatible ? errors.incompatible : '',
      !row.registry && t('Custom source', '自定义来源')].filter(Boolean).join(' · ');
    info.append(dot, name, meta);
    const plugin = embedded && connection.market.get(row.name);
    if (plugin?.icon) {
      const logo = document.createElement('img');
      logo.src = plugin.icon;
      logo.alt = '';
      logo.onerror = () => logo.remove();
      item.append(logo);
    }
    if (plugin?.title?.[lang] && plugin.title[lang] !== row.name) {
      name.textContent = plugin.title[lang];
      meta.textContent = row.name + ' · ' + meta.textContent;
    }
    item.append(info);
    const toggle = row.enabled ? 'disable' : 'enable';
    item.append(button(labels[toggle], () => ask(toggle, row), !row.enabled && !row.compatible));
    if (row.update) item.append(button(labels.update + ' ' + row.update, () => ask('update', row), !state.cli));
    const remove = button(labels.remove, () => ask('remove', row), !state.cli);
    remove.className = 'remove';
    item.append(remove);
    rows.append(item);
  }
  if (!rows.children.length) rows.textContent = t('No matching plugins.', '没有匹配的插件。');
  const history = el('snapshots');
  history.replaceChildren();
  for (const id of state.history) {
    const item = document.createElement('article');
    const label = document.createElement('div');
    label.textContent = date(id);
    item.append(label, button(labels.restore, () => ask('restore', null, id)));
    history.append(item);
  }
  if (!history.children.length) history.textContent = t('No snapshots yet.', '尚无快照。');
}

async function request(input) {
  if (busy) return;
  busy = true;
  show(t('Working…', '处理中…'));
  el('workspace').inert = true;
  try {
    const data = preview ? window.simulate(input) : await fetch(new URL('/api', location.href), {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Companion': access },
      body: JSON.stringify(input), credentials: 'omit', redirect: 'error'
    }).then(response => response.json());
    if (data.error === 'locked' && access) { location.reload(); return; }
    if (data.error) throw Error(data.error);
    show('');
    state = data;
    if (embedded) onState(state, input);
    render();
    if (input.confirm) show(preview ? t('Demo updated.', '演示状态已更新。') : t('Done. Restart DSH to apply.', '操作完成，请重新启动 DSH。'));
    if (input.action === 'check') show(t('Checked indexed npm releases.', '已核对市场中的 npm 版本。'));
  } catch (error) {
    if (input.confirm && error.message !== 'locked') el('workspace').hidden = false;
    show(errors[error.message] || t('Could not complete the request. Reload and retry.', '请求未完成，请刷新重试。'));
  } finally { busy = false; el('workspace').inert = false; }
}

el('filter').oninput = render;
el('refresh').onclick = () => request({ action: 'list' });
el('check').onclick = () => request({ action: 'check' });
el('rescue').onclick = () => ask('rescue');
el('quit').onchange = () => { el('confirm').disabled = !el('quit').checked; };
el('cancel').onclick = () => { pending = null; el('confirmation').hidden = true; render(); };
el('confirm').onclick = () => {
  if (!pending || !el('quit').checked) return;
  el('confirmation').hidden = true;
  request(pending);
  pending = null;
};
if (embedded) {
  connection.open = (diagnose, name = '') => {
    pending = null;
    el('confirmation').hidden = true;
    recovery = diagnose;
    el('filter').value = name;
    selection = 0;
    if (state) render();
    else if (!busy) request({ action: 'list' });
  };
  connection.sync = data => {
    if (!busy && !pending && data) { state = data; render(); }
  };
  connection.check = () => { if (!pending) return request({ action: 'check' }); };
} else if (preview || access) request({ action: 'list' });
else show(errors.locked);
