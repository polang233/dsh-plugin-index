import { test, expect } from '@playwright/test';
import {githubRepository} from '../../scripts/github-repository.mjs';

const INDEX_URL = 'https://dshopen.org/index.json';
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SITE = {
  en: { route: './', lang: 'en', brand: 'Open Plugin Market', selected: 'selected', updated: /Updated/ },
  zh: { route: './zh/', lang: 'zh-CN', brand: '开放插件市场', selected: '选中', updated: /更新/ },
  tw: { route: './zh-tw/', lang: 'zh-TW', brand: '開放外掛市場', selected: '選中', updated: /更新/ },
  // Japanese and Korean have no plugin pages of their own: their cards open the English ones.
  ja: { route: './ja/', lang: 'ja', brand: 'Open Plugin Market', selected: '選択', updated: /更新/, plugins: 'en' },
  ko: { route: './ko/', lang: 'ko', brand: 'Open Plugin Market', selected: '선택', updated: /업데이트/, plugins: 'en' }
};
const rankingLabel = { en: 'Show top', zh: '显示前几名', tw: '顯示前幾名', ja: '表示件数', ko: '표시 개수' };
// A quota-suspended build starts reads at the Worker. Other builds start at the gateway.
const readEndpoint = path => url => ['https://dshopen.org', 'https://dshopen.polang.workers.dev'].includes(url.origin) && url.pathname === '/api/' + path;
const stubRankingStats = page => page.route(readEndpoint('stats.json'), route => route.fulfill({ json: {
  schema: 1, today: { reads: 0, readers: 0 }, last30Days: { reads: 0, readers: 0, daily: [] }
} }));
// Keep automatic statistics and badge requests inside the test.
test.beforeEach(async ({ page }) => {
  await stubRankingStats(page);
  await page.route(readEndpoint('likes.json'), route => route.fulfill({ json: { schema: 1, likes: {} } }));
  await page.route(readEndpoint('stars'), route => route.fulfill({ json: { stars: 1234 } }));
  await page.route('https://img.shields.io/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="20"/>' }));
});

for (const language of Object.keys(SITE)) {
  const route = SITE[language].route;
  test(`${language}: directory filters, language navigation and layout`, async ({ page }) => {
    test.slow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()}: ${response.url()}`); });
    await page.goto(route);
    await expect(page.locator('html')).toHaveAttribute('lang', SITE[language].lang);
    await expect(page.locator('#index-url')).toHaveValue(INDEX_URL);
    await expect(page.locator('.languages > *')).toHaveCount(Object.keys(SITE).length);
    await expect(page.locator('.languages [aria-current]')).toHaveCount(1);
    const rows = page.locator('[data-plugin]');
    const index = await (await page.request.get('./index.json')).json();
    // The page ships 48 cards; the first view follows the columns: 24 for three, 16 for two, 12 for one.
    await expect(rows).toHaveCount(48);
    const columns = await page.locator('.plugin-list').evaluate(list => getComputedStyle(list).gridTemplateColumns.split(' ').length);
    const PAGE = { 1: 12, 2: 16, 3: 24 }[columns];
    await expect(page.locator('[data-plugin]:visible')).toHaveCount(PAGE);
    await expect(page.locator('[data-more]')).toBeVisible();
    await page.locator('[data-more]').click();
    // The first click shows the ready batch and readies a larger one; scrolling never loads more on its own.
    await expect(page.locator('[data-plugin]:visible')).toHaveCount(PAGE * 2);
    // The page already carries 48, so on narrow screens nothing more is fetched yet.
    await expect(rows).toHaveCount(Math.max(48, PAGE * 2 + PAGE / 2 * 3));
    await page.locator('[data-more]').click();
    await expect(page.locator('[data-plugin]:visible')).toHaveCount(PAGE * 2 + PAGE / 2 * 3);
    await page.mouse.wheel(0, 20000);
    await page.waitForTimeout(300);
    await expect(page.locator('[data-plugin]:visible')).toHaveCount(PAGE * 2 + PAGE / 2 * 3);
    await page.locator('[data-sort="stars"]').click();
    const stars = await page.locator('[data-plugin]:visible').evaluateAll(items => items.slice(0, 5).map(item => Number(item.dataset.sortStars ?? -1)));
    expect(stars).toEqual([...stars].sort((a, b) => b - a));
    await page.locator('[data-sort="default"]').click();
    const firstPackage = await rows.first().locator('.package-name').textContent();
    await page.locator('#plugin-search').fill(firstPackage.trim());
    // A package search can also match related packages with the same prefix.
    await expect(page.locator('.plugin-heading').getByText(firstPackage.trim(), {exact: true})).toBeVisible();
    await page.locator('#plugin-search').fill('no-match-783491');
    await expect(page.locator('#empty-results')).toBeVisible();
    await page.locator('[data-reset]').click();
    await expect(page.locator('[data-plugin]:visible')).toHaveCount(PAGE);
    const chip = page.locator('[data-chip]').nth(1);
    const category = await chip.getAttribute('data-chip');
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    const expectedCount = index.plugins.filter(plugin => plugin.metadata?.category === category).length;
    await expect(page.locator('[data-plugin]:visible')).toHaveCount(Math.min(PAGE, expectedCount));
    await page.locator('[data-chip=""]').click();
    await expect(page.locator('[data-plugin]:visible')).toHaveCount(PAGE);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const next = await page.locator('.languages a').first().getAttribute('data-lang');
    await page.locator('.languages a').first().click();
    await expect(page.locator('html')).toHaveAttribute('lang', SITE[next].lang);
    expect(errors).toEqual([]);
  });
  test(`${language}: catalog metadata, icons and screenshots`, async ({ page }, info) => {
    test.slow();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()}: ${response.url()}`); });
    await page.goto(route);
    const rows = page.locator('[data-plugin]');
    const snapshot = await (await page.request.get('./github.json')).json();
    const index = await (await page.request.get('./index.json')).json();
    // Sorting loads the rest of the catalog.
    await page.locator('[data-sort="stars"]').click();
    await expect(rows).toHaveCount(index.plugins.length, { timeout: 15000 });
    await page.locator('[data-sort="default"]').click();
    const starLinks = page.locator('[data-stars]');
    const expectedStars = index.plugins.flatMap(plugin => {
      const key = githubRepository(plugin.repository?.url)?.key;
      const repo = key && snapshot.repositories[key];
      return repo && ['ok', 'stale'].includes(repo.status) ? [repo] : [];
    });
    await expect(starLinks).toHaveCount(expectedStars.length);
    const actualStars = await starLinks.evaluateAll(links => links.map(link => ({href: link.href, stars: Number(link.dataset.stars), title: link.title})));
    expect(actualStars.map(link => (link.href + ':' + link.stars).toLowerCase()).sort()).toEqual(expectedStars.map(repo => (repo.url + '/stargazers:' + repo.stars).toLowerCase()).sort());
    expect(actualStars.every(link => link.title.includes('UTC'))).toBe(true);
    const downloads = await (await page.request.get('./downloads.json')).json();
    const expectedDownloads = Object.values(downloads.packages).filter(record => ['ok', 'stale'].includes(record.status));
    const downloadLinks = page.locator('[data-downloads]');
    await expect(downloadLinks).toHaveCount(expectedDownloads.length);
    const actualDownloads = await downloadLinks.evaluateAll(links => links.map(link => ({ count: Number(link.dataset.downloads), href: link.href, title: link.title })));
    expect(actualDownloads.map(item => item.href + ':' + item.count).sort()).toEqual(expectedDownloads.map(item => item.source + ':' + item.downloads).sort());
    expect(actualDownloads.every(item => /\d{4}-\d{2}-\d{2}/.test(item.title))).toBe(true);
    await expect(page.locator('[data-publisher]')).toHaveCount(index.plugins.filter(plugin => plugin.metadata.labels.some(id => id.startsWith('publisher-'))).length);
    await expect(page.locator('.brand')).toContainText(SITE[language].brand);
    await expect(rows.first().locator('.version')).toBeHidden();
    const below = rows.nth(1);
    // Anywhere on the card unfolds its details, text included.
    await rows.first().locator('.plugin-description').click({ position: { x: 10, y: 10 } });
    await expect(rows.first().locator('.version')).toBeVisible();
    await expect(rows.first().locator('.plugin-main')).toHaveAttribute('aria-expanded', 'true');
    await expect(rows.first().locator('[data-get]')).toHaveAttribute('data-get', /\S/);
    await rows.first().locator('.plugin-main').click({ position: { x: 6, y: 6 } });
    await expect(rows.first().locator('.version')).toBeHidden();
    expect(await below.isVisible()).toBe(true);
    expect(await downloadLinks.first().textContent()).not.toContain('/30');
    expect(await page.locator('.plugin-detail time').allTextContents()).toEqual(expect.arrayContaining([expect.stringMatching(SITE[language].updated)]));
    const icons = page.locator('.plugin-avatar img:not(.avatar-placeholder)');
    await expect(icons).toHaveCount(index.plugins.filter(plugin => plugin.icon).length);
    // Every plugin without its own logo shows the whale-girl placeholder instead of an initial.
    await expect(page.locator('.plugin-avatar img.avatar-placeholder')).toHaveCount(index.plugins.filter(plugin => !plugin.icon).length);
    if (await icons.count()) {
      await icons.first().scrollIntoViewIfNeeded();
      await expect.poll(() => icons.first().evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
    }
    if (language === 'en' && info.project.name === 'desktop') {
      const broken = await page.evaluate(async paths => {
        let next = 0;
        const failures = [];
        await Promise.all(Array.from({length: Math.min(8, paths.length)}, async () => {
          while (next < paths.length) {
            const path = paths[next++];
            const image = new Image();
            image.src = new URL(path, location.href).href;
            try { await image.decode(); } catch { failures.push(path); }
          }
        }));
        return failures;
      }, [...new Set(index.plugins.map(plugin => plugin.icon).filter(Boolean))]);
      expect(broken).toEqual([]);
    }
    await page.locator('#plugins').scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`${language}-directory.png`) });
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: info.outputPath(`${language}-page.png`) });
    expect(errors).toEqual([]);
  });
  test(`${language}: copy and clipboard failure recovery`, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(route);
    await page.locator('[data-copy]').click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(INDEX_URL);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('denied'); } } }));
    await page.locator('[data-copy]').click();
    await expect(page.locator('#index-url')).toBeFocused();
    expect(await page.locator('#index-url').evaluate(node => node.selectionEnd - node.selectionStart)).toBe(INDEX_URL.length);
    await expect(page.locator('#copy-status')).toContainText(SITE[language].selected);
  });
  test(`${language}: plugin pages link from the directory and back`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()}: ${response.url()}`); });
    await page.goto(route);
    const card = page.locator('[data-plugin]').first();
    const name = (await card.locator('[data-get]').getAttribute('data-get')).trim();
    const pages = SITE[language].plugins ?? language;
    await card.locator('.plugin-link').click();
    await expect(page).toHaveURL(new RegExp(`${escapeRegExp(SITE[pages].route.slice(2))}plugins/${escapeRegExp(name)}/$`));
    await expect(page.locator('html')).toHaveAttribute('lang', SITE[pages].lang);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.install-name .get-name')).toHaveText(name);
    await expect(page.locator('#index-url')).toHaveValue(INDEX_URL);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`plugins/${escapeRegExp(name)}/$`));
    // One per language with plugin pages, plus zh-HK and x-default.
    await expect(page.locator('link[rel="alternate"]')).toHaveCount(Object.values(SITE).filter(entry => !entry.plugins).length + 2);
    // Japanese and Korean lead to their home page from here.
    await expect(page.locator('.languages a[data-lang="ja"]')).toHaveAttribute('href', /(^|\/)ja\/$/);
    const structured = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(structured.map(item => JSON.parse(item)['@type'])).toEqual(['SoftwareApplication', 'BreadcrumbList']);
    // The language switch keeps the reader on the same plugin.
    const next = await page.locator('.languages a').first().getAttribute('data-lang');
    await page.locator('.languages a').first().click();
    await expect(page.locator('html')).toHaveAttribute('lang', SITE[next].lang);
    await expect(page.locator('.install-name .get-name')).toHaveText(name);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator('.brand').click();
    await expect(page.locator('#plugins')).toBeAttached();
    // The corner link opens the page too.
    const other = page.locator('[data-plugin]').nth(1);
    const otherName = (await other.locator('[data-get]').getAttribute('data-get')).trim();
    await other.locator('.page-link').click();
    await expect(page).toHaveURL(new RegExp(`plugins/${escapeRegExp(otherName)}/$`));
    await expect(page.locator('.detail-panel:not(:has(.install-steps)) .snippet code')).toContainText('img.shields.io/endpoint?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fbadge%2F');
    // The Open Market plugin is offered as an easier way to install and update.
    await expect(page.locator('.install-plugin code')).toHaveText('dsh plugin --profile desktop add dsh-open-market');
    expect(errors).toEqual([]);
  });
  test(`${language}: likes and the project's stars`, async ({ page }) => {
    let liked;
    await page.route('https://dshopen.org/api/like', async route => { liked = route.request().postDataJSON(); await route.fulfill({ json: { name: liked.name, likes: 5, counted: true } }); });
    await page.goto(route);
    const like = page.locator('[data-plugin]').first().locator('[data-like]');
    await expect(like).toBeVisible();
    await like.click();
    await expect(like).toHaveAttribute('aria-pressed', 'true');
    await expect(like.locator('[data-like-count]')).toHaveText('5');
    expect(liked).toEqual({ name: await like.getAttribute('data-like'), source: 'like' });
    await expect(page.locator('.github-link [data-gh-stars]')).toHaveText(/1[,.\s]?234/);
  });
  test(`${language}: usage stats page draws days and countries`, async ({ page }) => {
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await page.route(readEndpoint('stats.json'), route => route.fulfill({ json: {
      schema: 1, total: 5000, today: { reads: 900, readers: 400 },
      last30Days: { reads: 3000, readers: 1300, daily: [{ day: yesterday, reads: 2100, readers: 900 }, { day: today, reads: 900, readers: 400 }] },
      countries: { since: yesterday, today: [], last30Days: [{ country: 'TW', reads: 600, readers: 900 }, { country: 'CN', reads: 2000, readers: 250 }, { country: 'JP', reads: 300, readers: 100 }, { country: 'XX', reads: 100, readers: 50 }] }
    } }));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(route + 'stats/');
    await expect(page.locator('[data-tile="todayReads"] [data-value]')).toHaveText('900');
    await expect(page.locator('[data-tile="monthReads"] [data-value]')).toHaveText(/3[,.\s]?000/);
    await expect(page.locator('[data-series="readers"], [data-tile="todayReaders"], [data-tile="monthReaders"]')).toHaveCount(0);
    await expect(page.locator('[data-tile="plugins"] [data-value]')).toHaveText(/\d/);
    // Loads show by default; each chip adds or removes a line, and the last line cannot be switched off.
    await expect(page.locator('[data-daily] .series-line')).toHaveCount(1);
    await expect(page.locator('[data-daily] .series-point.is-today')).toHaveCount(1);
    await page.locator('[data-series="plugins"]').click();
    await expect(page.locator('[data-daily] .series-line')).toHaveCount(2);
    await page.locator('[data-series="reads"]').click();
    await page.locator('[data-series="plugins"]').click();
    await expect(page.locator('[data-daily] .series-line')).toHaveCount(1);
    await expect(page.locator('[data-countries] li')).toHaveCount(4);
    // The API can return countries in reader order. Use the 2,000 of 3,000 loads instead.
    await expect(page.locator('[data-countries] li').first().locator('strong')).toHaveText(/66[.,]7/);
    await expect(page.locator('[data-daily-table] tr')).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

// The English home page is the x-default: a browser set to Japanese or Korean lands on its own language, unless the reader picked one.
for (const [locale, lang] of [['ja-JP', 'ja'], ['ko-KR', 'ko'], ['zh-TW', 'zh-TW']]) {
  test(`English home sends a ${locale} browser to its language`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ locale });
    const page = await context.newPage();
    await page.goto(baseURL);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await page.evaluate(() => localStorage.setItem('opm-lang', 'en'));
    await page.goto(baseURL);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await context.close();
  });
}

test('content and the index URL remain available without JavaScript', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(baseURL);
  await expect(page.locator('#index-url')).toHaveValue(INDEX_URL);
  expect(await page.locator('[data-plugin]').count()).toBeGreaterThan(20);
  await expect(page.locator('[data-copy]')).toBeHidden();
  await expect(page.locator('[data-filters]')).toBeHidden();
  await context.close();
});

test('usage stats page shows the Cloudflare split as shares of loads', async ({ page }) => {
  await page.route(readEndpoint('stats.json'), route => route.fulfill({ json: {
    schema: 1, total: 100, today: { reads: 10, readers: 5 },
    last30Days: { reads: 100, readers: 50, daily: [{ day: new Date().toISOString().slice(0, 10), reads: 10, readers: 5 }] },
    countries: { source: 'cloudflare', metric: 'reads', since: null, today: [], last30Days: [{ country: 'CN', reads: 300 }, { country: 'MO', reads: 100 }] }
  } }));
  await page.goto('./zh/stats/');
  await expect(page.locator('[data-countries] li')).toHaveCount(2);
  await expect(page.locator('[data-countries] li').first().locator('strong')).toHaveText('75%');
  await expect(page.locator('[data-countries] li').nth(1).locator('.country-name')).toHaveText('中国澳门');
  await expect(page.locator('[data-countries-note]')).toContainText('Cloudflare');
  await expect(page.locator('.donut-label')).toHaveText('加载次数');
});

for (const language of Object.keys(SITE)) {
  test(`${language}: likes ranking switches between top 10 and 50 without refetching`, async ({ page }) => {
    const names = Object.fromEntries(Array.from({ length: 55 }, (_, at) => [`demo-${at}`, [`Demo ${at}`, null, '../../plugins/demo/']]));
    const likes = Object.fromEntries(Object.keys(names).reverse().map(name => [name, 55 - Number(name.slice(5))]));
    Object.assign(names, { zero: ['Zero'], negative: ['Negative'], fractional: ['Fractional'] });
    Object.assign(likes, { zero: 0, negative: -1, fractional: 1.5, unlisted: 999 });
    const requests = { likes: 0, names: 0 };
    await page.route(readEndpoint('likes.json'), route => {
      requests.likes++;
      return route.fulfill({ json: { schema: 1, likes } });
    });
    await page.route('**/stats/plugins.json', route => {
      requests.names++;
      return route.fulfill({ json: names });
    });
    await page.goto(SITE[language].route + 'stats/');
    const limit = page.getByRole('combobox', { name: rankingLabel[language], exact: true });
    const rows = page.locator('[data-like-ranking] li');
    await expect(limit).toBeEnabled();
    await expect(limit).toHaveValue('10');
    await expect(limit.locator('option')).toHaveText(['Top 10', 'Top 20', 'Top 30', 'Top 40', 'Top 50']);
    await expect(rows).toHaveCount(10);
    await expect(page.locator('[data-tile="likes"] [data-value]')).toHaveText('1,540');
    for (const count of [20, 30, 40, 50, 10]) {
      await limit.selectOption(String(count));
      await expect(rows).toHaveCount(count);
      await expect(rows.first().locator('.rank-name')).toHaveText('Demo 0');
      await expect(rows.last().locator('.rank-name')).toHaveText(`Demo ${count - 1}`);
      await expect(rows.last().locator('.rank')).toHaveText(String(count));
    }
    expect(requests).toEqual({ likes: 1, names: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

for (const count of [0, 3]) {
  test(`likes ranking handles ${count} liked plugins`, async ({ page }) => {
    const names = Object.fromEntries(Array.from({ length: count }, (_, at) => [`demo-${at}`, [`Demo ${at}`, null, '../../plugins/demo/']]));
    await page.route(readEndpoint('likes.json'), route => route.fulfill({ json: { likes: Object.fromEntries(Object.keys(names).map(name => [name, 1])) } }));
    await page.route('**/stats/plugins.json', route => route.fulfill({ json: names }));
    await page.goto('./stats/');
    const section = page.locator('section[aria-labelledby="likes-title"]');
    const limit = page.getByRole('combobox', { name: rankingLabel.en, exact: true });
    if (count) {
      await expect(section.locator('li')).toHaveCount(count);
      await limit.selectOption('50');
      await expect(section.locator('li')).toHaveCount(count);
    } else {
      await expect(section.locator('.chart-empty')).toContainText('No likes yet');
      await expect(limit).toBeHidden();
    }
  });
}

test('likes ranking failure keeps the selector hidden', async ({ page }) => {
  for (const url of [readEndpoint('likes.json'), 'https://dshopen.org/likes.json']) {
    await page.route(url, route => route.fulfill({ status: 503, body: 'Unavailable' }));
  }
  await page.goto('./stats/');
  await expect(page.locator('section[aria-labelledby="likes-title"]')).toBeHidden();
  await expect(page.getByRole('combobox', { name: rankingLabel.en, exact: true })).toBeHidden();
});

test('statistics fall back to the static copy when the edge functions and the Worker are unavailable', async ({ page }) => {
  // The chart fills missing days through today in UTC. Keep the clock on the sample day.
  const day = '2026-12-16';
  await page.clock.setFixedTime(new Date(`${day}T12:00:00Z`));
  const suspended = { status: 429, contentType: 'text/html', body: '<p>Edge function quota exceeded.</p>' };
  await page.route('https://dshopen.org/api/**', route => route.fulfill(suspended));
  await page.route('**/stars.json', route => route.fulfill({ json: { history: [['2026-12-16', 321]] } }));
  // A blocked workers.dev hangs rather than failing; the Worker's few seconds run out and the copy answers.
  await page.route('https://dshopen.polang.workers.dev/**', () => {});
  await page.route('https://dshopen.org/stats.json', route => route.fulfill({ json: {
    total: 30, today: { day, reads: 3, readers: 2 },
    last30Days: { reads: 30, readers: 9, daily: [{ day, reads: 3, readers: 2 }] }, countries: { reads: [], readers: [] }
  } }));
  await page.route('https://dshopen.org/likes.json', route => route.fulfill({ json: { schema: 1, likes: {} } }));
  await page.goto('./stats/');
  await expect(page.locator('[data-daily-table] tr')).toHaveCount(1, { timeout: 10_000 });
  await expect(page.locator('.github-link [data-gh-stars]')).toHaveText('321');
  await expect(page.locator('.stats-page .is-error')).toHaveCount(0);
});

test('a portfolio vote refreshes both the plugin count and the account total', async ({ page }) => {
  await page.route('https://github.com/*.png?size=192', route => route.abort());
  await page.route('https://dshopen.org/api/like', async route => {
    const { name } = route.request().postDataJSON();
    await route.fulfill({ json: { name, likes: 7, counted: true } });
  });
  await page.goto('./zh/authors/');
  await page.locator('[data-account] a').first().click();
  const avatar = page.locator('.owner-avatar');
  await expect(avatar.locator('img')).toHaveCount(0);
  await expect(avatar).toHaveText((await page.locator('.owner-name h1').innerText()).slice(1, 2).toUpperCase());
  const total = page.locator('[data-owner-likes]');
  await expect(total).toHaveText('0');
  const button = page.locator('[data-work] [data-like]').first();
  await button.click();
  await expect(button.locator('[data-like-count]')).toHaveText('7');
  await expect(total).toHaveText('7');
  const work = page.locator('[data-work]').first();
  await work.locator('[data-work-badge]').selectOption({ index: 1 });
  const image = await work.locator('.work-badge img').getAttribute('src');
  expect(decodeURIComponent(image)).toContain('type=listed');
  expect(await work.locator('.work-badge button').getAttribute('data-copy-text')).toContain(image);
  await page.locator('[data-work] .card-action').first().click();
  await expect(page.locator('#author-tools')).toBeVisible();
});

test('author badge selection, share card, and PNG download work on a plugin page', async ({ page }) => {
  await page.goto('./zh/');
  await page.locator('[data-plugin] .plugin-link').first().click();
  const name = await page.locator('.install-name .get-name').textContent();
  await page.locator('[data-badge-type]').selectOption('listed');
  const badge = await page.locator('.badge-preview img').getAttribute('src');
  expect(new URL(new URL(badge).searchParams.get('url')).searchParams.get('type')).toBe('listed');
  const snippet = page.locator('[data-badge-code]');
  const markdown = await snippet.locator('code').textContent();
  expect(markdown).toContain(badge);
  expect(markdown).toContain('https://dshopen.org/zh/plugins/' + name + '/');
  await expect(snippet.locator('button')).toHaveAttribute('data-copy-text', markdown);
  await page.locator('[data-badge-style]').selectOption('flat-square');
  await expect(snippet.locator('code')).toHaveText(/&style=flat-square/);
  await page.locator('[data-badge-style]').selectOption('for-the-badge');
  await expect(page.locator('.badge-preview img')).toHaveAttribute('height', '28');
  await expect(snippet.locator('button')).toHaveAttribute('data-copy-text', /&style=for-the-badge/);
  await page.locator('[data-badge-style]').selectOption({ index: 0 });
  await page.locator('[data-include-install]').check();
  await expect(snippet.locator('code')).toHaveText(/dsh plugin --profile desktop add|#install-title/);
  await page.locator('[data-include-install]').uncheck();
  await expect(snippet.locator('code')).toHaveText(markdown);

  await page.locator('[data-card]').click();
  const dialog = page.locator('.share-card');
  await expect(dialog).toBeVisible();
  const size = await dialog.locator('img').evaluate(async image => {
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  });
  expect(size).toEqual([1080, 1350]);
  const download = page.waitForEvent('download');
  await dialog.locator('a').click();
  expect((await download).suggestedFilename()).toBe(name.replace('/', '-') + '.png');
  await dialog.locator('.viewer-close').click();
  await expect(dialog).toBeHidden();
});
