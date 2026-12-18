import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { stripStarPrefix } from './descriptions.mjs';

const page = new URL('../packages/magpie-dsh-companion/page/', import.meta.url);
const groups = [
  ['dsh-open-market', 'dsh-config-manager', 'dsh-chat-import'],
  ['dsh-claude-move', '@zseven-w/dsh-crew', 'dsh-lark-link'],
  ['dsh-zotero', 'dsh-paper-workbench', 'dsh-obsidian'],
  ['dsh-image-gen', 'dsh-pet', 'dsh-whale-widget']
];
const names = groups.flat();
const translate = value => ({ en: value?.en || value?.zh || (typeof value === 'string' ? value : ''), zh: value?.zh || value?.en || (typeof value === 'string' ? value : '') });

// Only include public display fields. Never turn a Git pin into an npm command.
export function pageData(index, mode, display = {}) {
  const entries = index.plugins ?? index.packages;
  const list = mode === 'offline' ? names.map(name => {
    const item = entries.find(p => p.name === name);
    if (!item) throw new Error('Update the starter kit for ' + name);
    return item;
  }) : entries;
  const plugins = list.map((p, i) => {
    const release = p.versions?.[0];
    const category = p.metadata?.category ?? p.category;
    const info = display.plugins?.[p.name];
    const review = info?.signals?.maintainerReview;
    const description = translate(info?.description ?? p.description);
    const version = release?.version ?? p.version;
    const npm = release ? release.source?.type === 'npm' : !p.source;
    const safe = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/.test(p.name)
      && (!version || /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version));
    return {
      ...(/^icons\/[a-f0-9]{64}\.(?:svg|png|jpg|webp)$/.test(p.icon) ? { icon: '../' + p.icon } : {}),
      name: p.name, group: groups.findIndex(group => group.includes(p.name)) + 1,
      category, title: translate(p.title), description: { en: stripStarPrefix(description.en), zh: stripStarPrefix(description.zh) },
      version, dsh: release?.engines?.dsh,
      ...(mode === 'published' && i < 10 ? { rank: i + 1 } : {}),
      ...(mode === 'published' && version && review?.version === version ? { review: review.scope } : {}),
      ...(npm && safe ? { install: p.name + (version ? '@' + version : '') } : {})
    };
  });
  const categories = Object.fromEntries(Object.entries(index.metadata?.categories ?? {}).map(([id, item]) => [id, translate(item.title)]));
  return 'const catalog = ' + JSON.stringify({ mode, categories, plugins }).replaceAll('<', '\\u003c') + ';\n';
}

// A separate public view gets the exact same releases as this build. The
// installed Magpie page remains self-contained even without network access.
export async function writeCompanion(output, index, display, mode = 'published') {
  await mkdir(output, { recursive: true });
  for (const file of ['style.css', 'page.js', 'whale.png']) await copyFile(new URL(file, page), new URL(file, output));
  const html = await readFile(new URL('index.html', page), 'utf8');
  await writeFile(new URL('index.html', output), html.replace('<script src="_magpie/bridge.js"></script>', '<meta name="robots" content="noindex">'));
  await writeFile(new URL('picks.js', output), pageData(index, mode, display));
}
