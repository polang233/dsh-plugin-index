// Offline preview only. The host never packages this file.
const rows = [
  ['dsh-open-market', '0.5.1', true], ['dsh-zotero', '1.2.0', true],
  ['dsh-obsidian', '0.8.2', false], ['demo-missing', null, true]
].map(([name, version, enabled]) => ({ name, version, enabled, compatible: !!version, broken: !version, registry: true }));
const backups = new Map();
window.simulate = ({ action, id, name }) => {
  if (action === 'check') {
    const market = rows.find(r => r.name === 'dsh-open-market');
    if (market && market.version === '0.5.1') market.update = '0.5.2';
  } else if (action !== 'list') {
    backups.set(Date.now() + '-' + action, rows.map(r => ({ ...r })));
    const row = rows.find(r => r.name === name);
    if (action === 'restore') rows.splice(0, rows.length, ...backups.get(id).map(r => ({ ...r })));
    if (action === 'rescue') rows.forEach(r => { r.enabled = false; });
    if (action === 'enable' || action === 'disable') row.enabled = action === 'enable';
    if (action === 'remove') rows.splice(rows.indexOf(row), 1);
    if (action === 'update') { row.version = row.update; row.update = null; }
  }
  return { rows, cli: true, history: [...backups.keys()].reverse() };
};
