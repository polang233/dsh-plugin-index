// A repository account is a public grouping key. It can be a team, so
// preserve the author's own byline separately on the plugin page.
export function publisher(plugin) {
  const source = plugin.repository?.url ?? plugin.versions?.[0]?.source?.url;
  if (typeof source !== 'string' || !URL.canParse(source)) return;
  const url = new URL(source);
  const host = url.hostname.replace(/^www\./, '');
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return;
  if (!['github.com','gitee.com'].includes(host)) return;
  const match = /^\/([a-zA-Z0-9][a-zA-Z0-9_-]{0,79})\/[a-zA-Z0-9._-]+\/?$/.exec(url.pathname);
  if (!match) return;
  const name = match[1];
  const path = 'authors/' + host.split('.')[0] + '/' + name.toLowerCase() + '/';
  return { path, name, platform: host === 'github.com' ? 'GitHub' : 'Gitee', url: 'https://' + host + '/' + name };
}

export function authorGroups(plugins) {
  const groups = new Map();
  for (const [i, plugin] of plugins.entries()) {
    const owner = publisher(plugin);
    if (!owner) continue;
    if (!groups.has(owner.path)) groups.set(owner.path, { ...owner, entries: [] });
    groups.get(owner.path).entries.push({ plugin, rank: i + 1 });
  }
  return groups;
}
