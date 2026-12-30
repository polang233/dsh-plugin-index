import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { COPY, HEADERS, LANGUAGES, INITIAL_PLUGINS, edgeQuotaExceeded, pluginPageTitle, renderStars, writeSite } from '../scripts/site.mjs';

const plugin = { repository: { url: 'https://github.com/owner/plugin' } };
const snapshot = (stars, status = 'ok') => ({ repositories: { 'owner/plugin': { url: 'https://github.com/owner/plugin', stars, status, fetchedAt: '2026-10-18T05:26:39.262Z' } } });

test('star link preserves the exact count, source and fetch timestamp', () => {
  const html = renderStars(plugin, snapshot(1234), 'en');
  assert.match(html, /data-stars="1234"/);
  assert.match(html, /1,234/);
  assert.match(renderStars(plugin, snapshot(1234), 'zh'), /GitHub 仓库星数/);
  assert.match(html, /https:\/\/github.com\/owner\/plugin\/stargazers/);
  assert.match(html, /2026-10-18 05:26:39 UTC/);
});
test('measured zero and unavailable counts have different visible states', () => {
  assert.match(renderStars(plugin, snapshot(0), 'en'), /data-stars="0"/);
  assert.match(renderStars(plugin, {}, 'zh'), /暂不可用/);
  assert.doesNotMatch(renderStars(plugin, {}, 'en'), /data-stars=/);
});
test('a fallback count shows the number without cache wording', () => {
  assert.match(renderStars(plugin, snapshot(345, 'stale'), 'en'), /data-stars="345"/);
  assert.doesNotMatch(renderStars(plugin, snapshot(345, 'stale'), 'zh'), /缓存/);
});
test('non-GitHub repositories do not display a fabricated count', () => {
  assert.equal(renderStars({ repository: { url: 'https://gitee.com/owner/plugin' } }, {}, 'zh'), '');
});

test('hashed plugin icons are served as immutable', () => {
  assert.match(HEADERS, /^\/icons\/\*\n  Cache-Control: public, max-age=31536000, immutable\n  Access-Control-Allow-Origin: \*\n  X-Content-Type-Options: nosniff\n  Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:\n/);
});

test('local DSH clients can read the public screenshot catalog without credentials', () => {
  assert.match(HEADERS, /^\/display\.json\n  Access-Control-Allow-Origin: \*\n  X-Content-Type-Options: nosniff$/m);
  assert.doesNotMatch(HEADERS, /Access-Control-Allow-Credentials/i);
});

test('every language carries every piece of interface copy', () => {
  const shape = value => typeof value === 'function' ? 'function' : Array.isArray(value) ? `array:${value.length}` : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shape(item)])) : typeof value;
  const english = shape(COPY.en);
  for (const language of Object.keys(LANGUAGES)) {
    const own = shape(COPY[language]);
    // Alternate names are search terms, as many as each language needs.
    for (const key of Object.keys(english).filter(key => key !== 'alternateNames')) assert.deepEqual(own[key], english[key], `${language}.${key}`);
  }
});

test('Japanese and Korean have a home and stats page whose cards open the English plugin pages', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'site-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = pathToFileURL(dir + '/');
  const index = { format: 1, metadata: { categories: { tools: { title: { en: 'Tools', zh: '工具' } } } }, plugins: [{ name: 'demo-plugin', description: { en: 'Draws demo charts.', zh: '绘制演示图表。' }, versions: [{ version: '1.0.0', source: { type: 'npm' } }], metadata: { category: 'tools' } }] };
  await writeSite(index, { generatedAt: '2026-11-01T00:00:00Z' }, {}, {}, {}, { output });
  const read = path => readFile(new URL(path, output), 'utf8');
  const [ja, ko, names, english, sitemap, versions, missing] = await Promise.all(['ja/index.html', 'ko/index.html', 'ja/stats/plugins.json', 'plugins/demo-plugin/index.html', 'sitemap.xml', 'page-versions.json', '404.html'].map(read));
  for (const language of ['ja', 'ko']) await assert.rejects(read(`${language}/plugins/demo-plugin/index.html`), { code: 'ENOENT' });
  assert.match(ja, /<html lang="ja"/);
  assert.match(ja, /Draws demo charts\./);
  assert.match(ja, /ツール/);
  assert.match(ja, /data-href="\.\.\/plugins\/demo-plugin\/"/);
  assert.equal(JSON.parse(names)['demo-plugin'][2], '../../plugins/demo-plugin/');
  assert.match(ko, /<html lang="ko"/);
  assert.match(ko, /2026년 11월 1일/);
  // Home and stats list every language; plugin pages only the languages that have them.
  for (const html of [ja, ko]) for (const tag of ['en', 'zh-CN', 'zh-TW', 'zh-HK', 'ja', 'ko', 'x-default']) assert.match(html, new RegExp(`hreflang="${tag}" href=`));
  const alternates = [...english.matchAll(/<link rel="alternate" hreflang="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(alternates, ['en', 'zh-CN', 'zh-TW', 'zh-HK', 'x-default']);
  assert.doesNotMatch(english, /og:locale:alternate" content="(ja_JP|ko_KR)"/);
  // The switcher on a plugin page sends Japanese and Korean readers to their home page.
  assert.match(english, /<a href="\.\.\/\.\.\/ja\/" lang="ja" hreflang="ja" data-lang="ja"/);
  assert.match(english, /<a href="\.\.\/\.\.\/zh\/plugins\/demo-plugin\/" lang="zh-CN"/);
  assert.doesNotMatch(sitemap, /dshopen\.org\/(ja|ko)\/plugins\//);
  assert.match(sitemap, /<loc>https:\/\/dshopen.org\/ja\/stats\/<\/loc>/);
  assert.match(sitemap, /hreflang="ko" href="https:\/\/dshopen.org\/ko\/"/);
  const pages = JSON.parse(versions).pages;
  assert.equal(Object.keys(pages).filter(url => /\/(ja|ko)\/plugins\//.test(url)).length, 0);
  for (const language of ['ja', 'ko']) for (const path of ['', 'stats/']) assert.equal(pages[`https://dshopen.org/${language}/${path}`], null);
  assert.match(pages['https://dshopen.org/plugins/demo-plugin/'], /^[a-f0-9]{16}$/);
  assert.match(missing, /href="https:\/\/dshopen.org\/ja\/" lang="ja"/);
  assert.match(missing, /href="https:\/\/dshopen.org\/ko\/" lang="ko"/);
});

test('site reports issues, offers ranking limits and cleans historical description prefixes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'site-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = pathToFileURL(dir + '/');
  const index = { format: 1, plugins: [{ name: 'demo-plugin', description: { en: '★ 1,234 │ ★ 56 | Draws\n demo charts.', zh: '★ 12 │ 绘制\n 演示图表。' }, versions: [{ version: '1.0.0', source: { type: 'npm' } }] }] };
  const display = { plugins: { 'demo-plugin': { description: { en: '★ 9 │ ★ 8 | Selected\n description.', zh: '★ 9 │ ★ 8 | 精选\n 介绍。' } } } };
  // One plugin exercises the display override, the other the historical index fallback.
  index.plugins.push({ ...index.plugins[0], name: 'fallback-plugin' });
  await writeSite(index, {}, {}, {}, display, { output });
  const reports = { en: 'Report an issue', zh: '提交问题', tw: '提交問題', ja: '問題を報告', ko: '문제 신고' };
  const template = await readFile(new URL('../.github/ISSUE_TEMPLATE/bug.yml', import.meta.url), 'utf8');
  assert.match(template, /^name: Bug report/m);
  for (const [language, { dir: folder }] of Object.entries(LANGUAGES)) {
    const home = await readFile(new URL(folder + 'index.html', output), 'utf8');
    const stats = await readFile(new URL(folder + 'stats/index.html', output), 'utf8');
    assert.ok(home.includes(`href="https://github.com/polang233/dsh-plugin-index/issues/new?template=bug.yml">${reports[language]}</a>`), language);
    assert.doesNotMatch(home, /template=plugin-remove\.yml|★\s*[\d,]+\s*[│|]/);
    assert.match(home, /\{reads\}/);
    assert.match(stats, /data-tile="todayReads"/);
    assert.match(stats, /data-tile="monthReads"/);
    assert.doesNotMatch(home + stats, /\{readers\}|todayReaders|monthReaders|data-series="readers"|metricReaders/);
    assert.match(stats, /<label[^>]*data-like-limit-field[^>]*><span>[^<]+<\/span><select data-like-limit aria-controls="like-ranking" disabled>/);
    assert.deepEqual([...stats.matchAll(/<option value="(\d+)"( selected)?>Top \d+<\/option>/g)].map(([, value, selected]) => [Number(value), !!selected]), [[10, true], [20, false], [30, false], [40, false], [50, false]]);
  }
  for (const path of ['index.html', 'plugins/demo-plugin/index.html', 'plugins/fallback-plugin/index.html']) {
    const html = await readFile(new URL(path, output), 'utf8');
    assert.doesNotMatch(html, /★\s*[\d,]+\s*[│|]/);
    assert.match(html, path.includes('fallback') ? /Draws demo charts\./ : /Selected description\./);
  }
  assert.match(index.plugins[0].description.en, /^★/);
  assert.match(display.plugins['demo-plugin'].description.en, /^★/);
});

test('plugin pages show distinct project links and screenshots from catalog sources', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'site-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = pathToFileURL(dir + '/');
  const repository = { url: 'https://github.com/owner/plugin' };
  const index = { format: 1, metadata: { categories: { tools: { title: { en: 'Tools', zh: '工具' } } } }, plugins: [
    { name: 'with-preview', repository, homepage: 'https://github.com/owner/plugin/wiki', metadata: { category: 'tools' } },
    { name: 'duplicate', repository, homepage: 'https://github.com/Owner/Plugin.git/#readme' },
    { name: 'deep-blend', repository: { url: 'https://github.com/pearjelly/deep-blend' }, homepage: 'https://github.com/pearjelly/deep-blend#quick-start' },
    { name: 'invalid', repository, homepage: 'https://user:pass@example.com/' },
    { name: 'website-only', homepage: 'https://example.com/' },
    { name: 'single-preview' },
    { name: 'discovered-preview', repository: { url: 'https://github.com/owner/another' }, homepage: 'https://github.com/owner/another#readme' },
    { name: 'package-preview' },
    { name: 'docs-and-website', repository: {url: 'https://github.com/owner/docs-and-website'}, homepage: 'https://github.com/owner/docs-and-website/tree/main/docs' }
  ] };
  const screenshots = [{ url: 'https://raw.githubusercontent.com/owner/plugin/abc/preview.png', alt: 'Compare charts < A & B' }];
  const display = { plugins: {
    'with-preview': { screenshots: [...screenshots, { url: 'https://raw.githubusercontent.com/owner/plugin/abc/another.png', alt: 'Second view' }] },
    'single-preview': { screenshots }, duplicate: { screenshots: [] }
  } };
  const packageScreenshot = {url: 'https://cdn.jsdelivr.net/npm/package-preview@1.0.0/docs/demo.png', alt: ''};
  const readmeScreenshot = {url: 'https://raw.githubusercontent.com/owner/another/HEAD/demo.png', alt: 'Detected preview'};
  const evidence = {
    packages: [{name: 'package-preview', display: {screenshots: [packageScreenshot]}}],
    repositoryPreviews: {
      'with-preview': { screenshots: [readmeScreenshot] },
      'discovered-preview': { screenshots: [readmeScreenshot] },
      'package-preview': { screenshots: [readmeScreenshot] },
      duplicate: { screenshots: [readmeScreenshot] }
    }
  };
  const snapshot = {repositories: {
    'owner/another': {homepage: 'https://another.example/'},
    'owner/docs-and-website': {homepage: 'https://docs-and-website.example/'}
  }};
  await writeSite(index, evidence, snapshot, {}, display, { output });
  const read = path => readFile(new URL(path, output), 'utf8');
  const [detail, duplicate, deepBlend, invalid, websiteOnly, single, home, chinese, traditional] = await Promise.all([
    'plugins/with-preview/index.html', 'plugins/duplicate/index.html', 'plugins/deep-blend/index.html', 'plugins/invalid/index.html', 'plugins/website-only/index.html',
    'plugins/single-preview/index.html', 'index.html', 'zh/plugins/with-preview/index.html', 'zh-tw/plugins/with-preview/index.html'
  ].map(read));
  assert.match(detail, /class="link-source" href="https:\/\/github\.com\/owner\/plugin"[^\n]+View source/);
  assert.match(detail, /class="link-website" href="https:\/\/github\.com\/owner\/plugin\/wiki"[^\n]+Visit website/);
  assert.ok(deepBlend.includes('class="link-website" href="https://github.com/pearjelly/deep-blend#quick-start"'), 'DeepBlend’s quick-start link is available beside its source');
  assert.match(detail, /data-zoom href="https:\/\/raw\.githubusercontent\.com\/owner\/plugin\/abc\/preview\.png"/);
  assert.match(detail, /<img[^>]+alt="Compare charts &lt; A &amp; B"/);
  assert.doesNotMatch(detail, /<figcaption>/);
  assert.match(detail, /class="detail-grid detail-grid-with-screenshots"/);
  assert.match(detail, /class="plugin-screenshot-slide" role="group" aria-roledescription="slide" aria-label="Screenshot 1 of 2"/);
  assert.match(detail, /id="plugin-screenshot-track" role="group" aria-label="Screenshots" tabindex="0"/);
  assert.match(detail, /data-screenshot-previous aria-label="Previous screenshot"/);
  assert.match(detail, /data-screenshot-next aria-label="Next screenshot"/);
  assert.match(detail, /class="plugin-screenshot-viewport">\s*<div class="plugin-screenshot-controls"/);
  assert.match(detail, /id="plugin-screenshot-track"[^>]*><div class="plugin-screenshot-slide".*><div class="plugin-screenshot-slide"/);
  assert.match(detail, /<p class="detail-lead">.*<\/p>\s*<div class="detail-meta">[\s\S]*class="plugin-tag plugin-category"/);
  assert.match(detail, /<dialog[^>]+data-viewer/);
  assert.match(single, /id="plugin-screenshot-track"/);
  assert.match(single, /class="detail-grid detail-grid-with-screenshots detail-grid-single-screenshot"/);
  assert.doesNotMatch(single, /data-screenshot-controls/);
  for (const html of [duplicate, invalid]) {
    assert.doesNotMatch(html, /class="link-website"|id="plugin-screenshot-track"|data-viewer/);
  }
  assert.match(websiteOnly, /class="link-website" href="https:\/\/example\.com\/"/);
  assert.doesNotMatch(websiteOnly, /class="link-source"/);
  assert.doesNotMatch(home, /owner\/plugin\/wiki|id="plugin-screenshot-track"/);
  assert.match(chinese, /界面预览|查看源码/);
  assert.match(traditional, /介面預覽|檢視原始碼/);
  const [discovered, packagePreview, docsAndWebsite] = await Promise.all([
    'plugins/discovered-preview/index.html', 'zh/plugins/package-preview/index.html', 'plugins/docs-and-website/index.html'
  ].map(read));
  assert.ok(discovered.includes('class="link-source" href="https://github.com/owner/another"'));
  assert.ok(discovered.includes('class="link-website" href="https://another.example/"'));
  assert.ok(discovered.includes(`data-zoom href="${readmeScreenshot.url}"`));
  assert.ok(packagePreview.includes(`data-zoom href="${packageScreenshot.url}"`));
  assert.ok(!packagePreview.includes(readmeScreenshot.url));
  assert.ok(!detail.includes(readmeScreenshot.url));
  assert.ok(docsAndWebsite.includes('class="link-website" href="https://docs-and-website.example/"'));
  assert.ok(docsAndWebsite.includes('class="link-docs" href="https://github.com/owner/docs-and-website/tree/main/docs"'));
});

test('page titles are sized per page and the 404 page has its own layout', async t => {
  const css = await readFile(new URL('../site/site.css', import.meta.url), 'utf8');
  // A language selector outranks .detail-head h1 and .stats-intro h1, so it must never carry a size of its own.
  // Every rule, inside media queries too: any selector in its list that is a bare `html:is([lang…]) h1` forbids a size.
  const split = selectors => { const parts = []; let depth = 0, current = ''; for (const char of selectors) { if (char === ',' && !depth) { parts.push(current.trim()); current = ''; continue; } depth += char === '(' ? 1 : char === ')' ? -1 : 0; current += char; } return [...parts, current.trim()]; };
  let languageHeadings = 0;
  for (const [, selectors, body] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!split(selectors).some(selector => /^html:is\(\[lang[^)]*\) h1$/.test(selector))) continue;
    languageHeadings++;
    assert.doesNotMatch(body, /font-size/, selectors.trim());
  }
  assert.ok(languageHeadings >= 1, 'the language heading rule is still there to guard');
  // Traditional Chinese pages are CJK pages too.
  for (const [list] of css.matchAll(/html:is\(\[lang[^)]*\)/g)) assert.match(list, /zh-TW/, list);
  // Plugin logos show whole inside their frame.
  assert.doesNotMatch(css, /\.plugin-avatar img \{[^}]*scale\(/);
  const dir = await mkdtemp(join(tmpdir(), 'site-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = pathToFileURL(dir + '/');
  await writeSite({ format: 1, plugins: [] }, { generatedAt: '2026-11-01T00:00:00Z' }, {}, {}, {}, { output });
  const missing = await readFile(new URL('404.html', output), 'utf8');
  assert.match(missing, /<main class="shell not-found">/);
  assert.doesNotMatch(missing, /<main class="[^"]*\bhero\b/);
});

test('home page titles stay within the 70 characters search engines show', () => {
  for (const [language, copy] of Object.entries(COPY)) {
    assert.ok([...copy.title].length <= 70, `${language} title is ${[...copy.title].length} characters: ${copy.title}`);
  }
});

test('the static directory reaches the last batch and publication checks catch missing crawl files', async t => {
  const { checkCrawlFiles } = await import('../scripts/check-published.mjs');
  const { INDEXNOW_KEY } = await import('../scripts/indexnow.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'directory-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = pathToFileURL(dir + '/');
  const names = Array.from({ length: INITIAL_PLUGINS }, (_, i) => 'sample-' + i);
  const last = '@example/sample-tool-with-a-long-package-name';
  names.push(last);
  const plugins = names.map(name => ({ name, versions: [{ version: '1.0.0', source: { type: 'npm' } }] }));
  const read = path => readFile(new URL(path, output), 'utf8');
  await writeSite({ format: 1, plugins }, { generatedAt: '2026-12-16T01:00:00Z' }, {}, {}, {}, { output });
  const base = 'https://dshopen.org/';
  const fetchFiles = async url => {
    const path = url.pathname.slice(1);
    return new Response(await read(path.endsWith('/') ? path + 'index.html' : path));
  };
  const pages = JSON.parse(await read('page-versions.json')).pages;
  const sitemap = await read('sitemap.xml');
  assert.doesNotMatch(sitemap, /<lastmod>/);
  assert.equal(await checkCrawlFiles(base, names, fetchFiles), Object.keys(pages).length);
  for (const prefix of ['', 'zh/', 'zh-tw/']) {
    const home = await read(prefix + 'index.html');
    assert.match(home, /class="directory-link" href="[^"]*plugins\/"/);
    assert.ok(!home.includes(last));
    const path = prefix + 'plugins/';
    assert.ok(pages[base + path]);
    assert.ok((await read(path + 'index.html')).includes(`href="${last}/"`));
    const detail = await read(path + last + '/index.html');
    assert.ok(detail.includes(`href="${base}${path}${last}/"`));
    assert.ok(detail.includes('dshopen.polang.workers.dev%2Fbadge%2F'));
    assert.ok(detail.match(/<title>(.*?)<\/title>/)[1].length <= 70);
  }
  assert.ok(pluginPageTitle(last, 'en').startsWith(last));
  assert.equal(Array.from(pluginPageTitle('🚀'.repeat(72), 'en')).length, 70);
  assert.equal(pluginPageTitle('Demo', 'en'), COPY.en.pluginTitle('Demo'));
  for (const [path, body, error] of [
    ['robots.txt', 'User-agent: *\nDisallow: /', /robots/],
    [INDEXNOW_KEY + '.txt', 'wrong', /key file/],
    ['sitemap.xml', sitemap.replace(base + 'plugins/' + last + '/', base), /Sitemap/],
    ['plugins/', '<html>oops</html>', /directory/]
  ]) {
    await assert.rejects(checkCrawlFiles(base, names, url => url.pathname === '/' + path ? new Response(body) : fetchFiles(url)), error);
  }
});

test('only the EdgeOne quota response disables automatic gateway reads', async () => {
  const html = (status, body) => async url => {
    assert.equal(url, 'https://dshopen.org/api/network-health');
    return new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
  const quota = '<p>Edge function quota exceeded.</p>';
  assert.equal(await edgeQuotaExceeded(html(429, quota)), true);
  assert.equal(await edgeQuotaExceeded(html(429, 'Too many requests')), false);
  assert.equal(await edgeQuotaExceeded(html(503, quota)), false);
  assert.equal(await edgeQuotaExceeded(async () => Response.json({ error: quota }, { status: 429 })), false);
  assert.equal(await edgeQuotaExceeded(async () => { throw new Error('timeout'); }), false);
  assert.equal(await edgeQuotaExceeded(async () => Response.json({ snapshot: true })), false);
});

test('quota suspension changes read endpoints for one build and preserves the signed vote route', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'site-quota-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = pathToFileURL(dir + '/');
  const index = { format: 1, plugins: [{ name: 'demo', versions: [] }] };
  for (const edgeSuspended of [true, false]) {
    await writeSite(index, {}, {}, {}, {}, { output, edgeSuspended });
    const base = edgeSuspended ? 'https://dshopen.polang.workers.dev' : 'https://dshopen.org';
    for (const path of ['index.html', 'zh/stats/index.html', 'plugins/demo/index.html']) {
      const html = await readFile(new URL(path, output), 'utf8');
      const messages = JSON.parse(html.match(/<script id="site-messages" type="application\/json">(.*?)<\/script>/)[1]);
      assert.equal(messages.starsApi, base + '/api/stars');
      assert.equal(messages.likesUrl, base + '/api/likes.json');
      assert.equal(messages.statsUrl, base + '/api/stats.json');
      assert.equal(messages.likeApi, 'https://dshopen.org/api/like');
      if (path.includes('stats/')) {
        assert.ok(html.includes(`data-stats="${messages.statsUrl}"`));
        assert.ok(html.includes(`href="${messages.statsUrl}"`));
        assert.equal(JSON.parse(html.match(/<script id="stats-messages" type="application\/json">(.*?)<\/script>/)[1]).likesUrl, messages.likesUrl);
      }
    }
  }
});

test('author tools use scoped canonical links and expose earned badges only', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'author-tools-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = pathToFileURL(dir + '/');
  const plugins = Array.from({ length: 11 }, (_, i) => ({
    name: '@scope/p' + i, versions: [{ version: '0.1.0', source: { type: 'npm' } }],
    metadata: { labels: i === 0 ? ['trending', 'verified'] : ['verified'] }
  }));
  const reviewed = version => ({ signals: { maintainerReview: { version, scope: 'package', reviewedAt: '2026-11-01' } } });
  const display = { plugins: { '@scope/p0': reviewed('0.1.0'), '@scope/p10': reviewed('0.0.1') } };
  await writeSite({ format: 1, plugins }, {}, {}, {}, display, { output });
  const read = path => readFile(new URL(path, output), 'utf8');
  const english = await read('plugins/@scope/p0/index.html');
  assert.match(english, /data-image="https:\/\/img.shields.io\/endpoint\?url=.*%2540scope%2Fp0.json%3Flang%3Den%26type%3Dreview"/);
  assert.match(english, /data-badge-style/);
  assert.match(english, /option value="for-the-badge"/);
  assert.match(english, /option value="trending"/);
  assert.match(english, /option value="pick"/);
  assert.match(english, /Featured #1/);
  assert.match(english, /class="share-card"/);
  assert.match(english, /data-copy-card/);
  assert.match(english, /data-include-install="Open DSH Desktop once, then quit it completely\. The standalone npm CLI cannot manage Desktop plugins\. Use the CLI bundled with DSH Desktop: `dsh plugin --profile desktop add @scope\/p0@0.1.0`"/);
  assert.equal((english.match(/data-badge-code/g) ?? []).length, 1);
  const zh = await read('zh/plugins/@scope/p10/index.html');
  assert.match(zh, /生成宣传卡/);
  assert.match(zh, /data-include-install="请先启动一次 DSH 桌面版并完全退出。npm 单独安装的 CLI 无法管理桌面版插件，请使用桌面版自带的 CLI： `dsh plugin --profile desktop add @scope\/p10@0.1.0`"/);
  assert.match(zh, /class="install-plugin-note">请先启动一次 DSH 桌面版并完全退出。npm 单独安装的 CLI 无法管理桌面版插件，请使用桌面版自带的 CLI：<\/p>/);
  assert.match(await read('index.html'), /Open DSH Desktop once, then quit it completely\. The standalone npm CLI cannot manage Desktop plugins\. Use the CLI bundled with DSH Desktop:/);
  assert.match(zh, /option value="listed"/);
  assert.doesNotMatch(zh, /option value="(?:trending|review|pick)"/);
  const tw = await read('zh-tw/plugins/@scope/p0/index.html');
  assert.match(tw, /https:\/\/dshopen.org\/zh-tw\/plugins\/@scope\/p0\//);
  assert.match(tw, /儲存 PNG|保存 PNG/);
  const bundle = await read('assets/author-card.js');
  assert.match(bundle, /createCard/);
  assert.doesNotMatch(bundle, /from ['"]uqr['"]/);
  const companion = await read('companion/index.html');
  assert.doesNotMatch(companion, /_magpie\/bridge/);
  const { plugins: published } = JSON.parse((await read('companion/picks.js')).slice('const catalog = '.length, -2));
  assert.equal(published[0].install, '@scope/p0@0.1.0');
  assert.equal(published[0].review, 'package');
  assert.equal(published[0].rank, 1);
  assert.equal(published[10].review, undefined);
  assert.equal(published[10].rank, undefined);
});

test('author portfolios group verified source accounts, preserve bylines and expose sharing tools', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'authors-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = pathToFileURL(dir + '/');
  const plugins = ['https://github.com/Studio/a', 'https://github.com/studio/b.git', 'https://gitee.com/studio/c',
    'https://github.com.invalid/studio/z'].map((url, i) => ({
    name: 'example-' + i, author: 'Jane', repository: { url }, versions: [{ version: '1.2.0', source: { type: 'npm' } }]
  }));
  const downloads = { packages: Object.fromEntries(plugins.map(p => [p.name, { status: 'ok', downloads: 50 }])) };
  await writeSite({ format: 1, plugins }, {}, {}, downloads, {}, { output });
  const read = path => readFile(new URL(path, output), 'utf8');
  const owner = await read('zh/authors/github/studio/index.html');
  const home = await read('zh/index.html');
  assert.match(home, /data-search="[^"]*example-0[^"]*Jane @Studio/);
  assert.doesNotMatch(home, /data-search="[^"]*example-3[^"]*@studio/i);
  assert.match(owner, /<strong>100<\/strong>/);
  assert.match(owner, /github.com\/Studio.png\?size=192/);
  assert.equal(owner.match(/data-work-badge/g).length, 2);
  assert.match(owner, /data-copy-text="\[!\[开放插件市场\].*?example-0.json.*?https:\/\/dshopen.org\/zh\/plugins\/example-0\//);
  assert.doesNotMatch(owner, /仓库 Star/);
  assert.match(owner, /data-work="example-0"/);
  assert.match(owner, /data-work="example-1"/);
  assert.doesNotMatch(owner, /example-2|example-3/);
  assert.match(owner, /data-copy-text="https:\/\/dshopen.org\/zh\/authors\/github\/studio\/"/);
  assert.match(owner, /example-1\/#author-tools/);
  assert.match(await read('authors/gitee/studio/index.html'), /data-work="example-2"/);
  assert.match(await read('zh-tw/authors/index.html'), /data-author-search/);
  const detail = await read('plugins/example-0/index.html');
  assert.match(detail, /<dd>Jane<\/dd>/);
  assert.match(detail, /authors\/github\/studio\//);
  assert.doesNotMatch(await read('plugins/example-3/index.html'), /class="author-link"/);
  const { checkCrawlFiles } = await import('../scripts/check-published.mjs');
  await checkCrawlFiles('https://dshopen.org/', plugins.map(p=>p.name), async url => new Response(
    await read(url.pathname.slice(1) + (url.pathname.endsWith('/') ? 'index.html' : ''))), plugins);
});

test('a shared repository contributes stars once and the newest plugin leads the release link', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'portfolio-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = pathToFileURL(dir + '/');
  const plugins = ['first', 'latest'].map((name, i) => ({
    name, repository: { url: 'https://github.com/studio/tools' },
    versions: [{ version: '1.0.0', publishTimestamp: 1750000000 + i * 86400, source: { type: 'npm' } }]
  }));
  const snapshot = { repositories: { 'studio/tools': { stars: 42, status: 'ok', fetchedAt: '2026-03-10' } } };
  await writeSite({ format: 1, plugins }, {}, snapshot, {}, {}, { output });
  const html = await readFile(new URL('authors/github/studio/index.html', output), 'utf8');
  assert.match(html, /<strong>42<\/strong> Repository stars/);
  assert.match(html, /class="last-release">[^<]+<a href="[^"]*plugins\/latest\/"/);
});
