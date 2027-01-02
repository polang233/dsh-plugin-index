<div align="center">

<img src="site/logo-256.png" alt="The Open Plugin Market whale maid" width="180">

# Open Plugin Market · DSH plugin market

**The plugin index and daily picks for DeepSeek Harness (DSH)**

[![Plugins](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fdshopen.org%2Findex.json&query=%24.plugins.length&label=plugins&color=2563eb)](https://dshopen.org/)
[![Index usage](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fstats.json&query=%24.total&label=index%20usage&color=16a34a)](https://dshopen.org/stats/)
[![Usage today](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fstats.json&query=%24.today.reads&label=usage%20today&color=7c3aed)](https://dshopen.org/stats/)
[![Stars](https://img.shields.io/github/stars/polang233/dsh-plugin-index?style=flat&label=stars&color=f59e0b)](https://github.com/polang233/dsh-plugin-index/stargazers)
[![npm](https://img.shields.io/npm/v/dsh-open-market?label=npm&color=0891b2&logo=npm)](https://www.npmjs.com/package/dsh-open-market)
[![Open Plugin Market](https://img.shields.io/endpoint?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fbadge%2Fdsh-open-market.json%3Flang%3Den&color=db2777)](https://dshopen.org/plugins/dsh-open-market/)

[Website](https://dshopen.org/) · [Usage stats](https://dshopen.org/stats/) · [Submit a plugin](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-add.yml) · [简体中文](README.md) · [日本語](README.ja.md)

[![Install in Magpie](https://img.shields.io/badge/Magpie-DSH_Companion-215be0?style=for-the-badge)](https://usemagpie.ai/p/github/polang233/dsh-plugin-index)

</div>

A community **plugin market** and **plugin index** for DeepSeek Harness (DSH), listing hundreds of community plugins: tools, skills, memory, UI and workflows. Add it as an **index source** in the official Discover tab, install the plugin for a standalone Open Market page inside DSH, or search, filter and like plugins on [dshopen.org](https://dshopen.org/).

**Stars aren't everything.** The default picks change every six hours and put fast-growing, actively shipped, genuinely good plugins first, with verification, downloads and stars as supporting signals. Established favourites can't hog the list, so new projects and newcomers' plugins get a chance at the first screen and a wider audience.

## Quick start

**Option 1: Add the index source.** switch on **Custom plugin markets** under **Plugins → Experimental plugins**, then go to **Discover → Add index source** and paste:

```text
https://dshopen.org/index.json
```

<p><img src="docs/images/add-index.webp" alt="Adding the dshopen.org index URL under Discover → Index sources" width="49%"> <img src="docs/images/discover-list-en.webp" alt="Browsing Open Plugin Market in Discover after adding it" width="49%"></p>

**Option 2: Install the plugin.** [`dsh-open-market`](https://www.npmjs.com/package/dsh-open-market) switches on Custom plugin markets and adds the index for you, from the next start of DSH.

Open DSH Desktop once, quit it completely and run the following command with its bundled CLI. The npm CLI cannot manage Desktop plugins.

```bash
dsh plugin --profile desktop add dsh-open-market
```

It also adds an **Open Market** tab to the Plugins page: today's picks, rows ranked by likes and growth, and the whole catalog. Open a card for details, likes and install; save plugins to grouped favorites, and enable, update or uninstall local plugins from **Manage plugins**.

![The Open Market tab on the DSH Plugins page](docs/images/open-market-en.webp)

### Whale Maid theme

Open Market also ships an optional theme in the style of the [dshopen.org](https://dshopen.org/) website: ink outlines, hard shadows, macaron colours and the whale maid in empty spaces. It covers the sidebar, conversations, code blocks, menus, dialogs and settings and leaves the layout alone. Turn on **Whale Maid theme** in the Open Market settings; pick light or dark on its own or follow DSH (the default), and turning it off restores DSH right away.

<p><img src="docs/images/theme-market-en.webp" alt="Open Market in the Whale Maid theme, light" width="49%"> <img src="docs/images/theme-manage-en.webp" alt="Manage plugins in the Whale Maid theme, dark" width="49%"></p>

[![The Open Plugin Market website home](docs/images/home-en.webp)](https://dshopen.org/)

![Open Plugin Market website catalog](docs/images/catalog-en.webp)

## Find DSH plugins from another agent

[DSH Companion for Magpie](packages/magpie-dsh-companion/) opens today’s recommendations and detects the local DSH profile automatically. [DSH Plugin Finder](skills/dsh-plugin-finder/) works as a standalone skill or a local MCP server. Ask for a DSH plugin that exports Zotero notes. The query stays local and the finder never installs plugins. See the [setup guide](docs/companion.md).

Add the companion directly from this repository. Choose individual plugins or whole kits, then review the desktop commands or copy a prompt to check the selected packages. The companion retrieves the market index, likes and icons from dshopen.org. Installed plugins are filtered locally.

```sh
magpie plugin add github:polang233/dsh-plugin-index
```

**Local management** lets you enable, disable, update or uninstall third-party desktop bundles. If DSH fails at startup, disable all third-party bundles or restore a saved manifest and lockfile. Quit DSH before making changes. Open the manager from Magpie Desktop to connect automatically. See [local management](docs/companion.md#local-management).

To use the finder as a standalone skill, install it from the same repository.

```sh
npx skills add polang233/dsh-plugin-index --skill dsh-plugin-finder
```

For local search with Node.js 24+, set your stdio client to run `npx -y dsh-plugin-finder-mcp`. See [npm](https://www.npmjs.com/package/dsh-plugin-finder-mcp) and [skills.sh](https://www.skills.sh/polang233/dsh-plugin-index/dsh-plugin-finder) for installation details.

Use this URL in a Streamable HTTP client. Queries go to dshopen.org. Keep sensitive information out of searches.

`https://mcp.dshopen.org/mcp` · [Skill & MCP](https://dshopen.org/#agents)

## Labels and sorting

✅ Verified · Reviewed by this market (see the [latest security review](docs/reviews/plugin-security-review-2026-10-27.md)) · 🔥 Rising · ⚡ Frequent updates (10+ releases in 30 days) · ◷ four update-age buckets · ↓ seven download tiers · ♥ likes from the website or the Open Market tab (once per person, plugin and day, including installs; totals below 50 do not decay; every three days, totals of at least 50 lose 1%, rounded down with a minimum deduction of one). *Default* rotates ten front-page plugins every six hours from a weekly pool of about 280 qualified entries, weighted by quality, and at least 40% of each week's pool was not in the last one. *⊙ Smart picks* rotates on the same schedule, with mostly random rotation and a small preference for recent updates and growth, and keeps three of its ten front-page places for plugins listed in the last ten days. *⚄ Random resources* reshuffles independently each day. The index rebuilds every six hours; rotation follows calendar days in UTC+8. See [metrics and exposure history](docs/market-display.md).

## Author portfolios and sharing

Search the [author directory](https://dshopen.org/authors/) by package or source account. Each GitHub or Gitee account has a shareable portfolio with its plugins, current likes, featured picks and 30-day npm downloads when all counts are available. A source account may represent a team.

Choose **Create badges or a share card** on a portfolio. Include the installation instructions in the Markdown or copy the image directly. The 1080 × 1350 PNG links to installation instructions via a QR code.

## Submit a plugin

[Open a request](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-add.yml): plugins need public source code, an installable npm release and a declared license (a pinned Git commit works with maintainer approval; see the [contributing guide](.github/CONTRIBUTING.md)). Plugins with their own logo and a complete description are reviewed first.

For listing changes, reply to the original Issue even if closed, or [request an update](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-update.yml) if the thread is unavailable. No PR needed. To take one down, [request removal](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-remove.yml).

Your plugin page has a **README badges & sharing** section. Copy a live badge for likes or listing status. Version review, featured rank and trending badges appear when applicable. **Make a share card** saves a PNG with a QR code linking to your plugin page.

For the likes badge below, replace `dsh-pet` with your package name. For a scoped package such as `@scope/name`, copy the Markdown from its plugin page to get the correct URL encoding.

```md
[![Open Plugin Market](https://img.shields.io/endpoint?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fbadge%2Fdsh-pet.json%3Flang%3Den)](https://dshopen.org/plugins/dsh-pet/)
```

[![Open Plugin Market](https://img.shields.io/endpoint?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fbadge%2Fdsh-pet.json%3Flang%3Den)](https://dshopen.org/plugins/dsh-pet/)

## Spare a star ⭐

A star is the simplest thank-you a developer gets, and it feeds the recommendations here too. If a plugin earns a place in your setup, star its repo. The next star could be someone starring yours.

<a href="https://www.star-history.com/#polang233/dsh-plugin-index&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=polang233/dsh-plugin-index&amp;type=Date&amp;theme=dark">
    <img src="https://api.star-history.com/svg?repos=polang233/dsh-plugin-index&amp;type=Date" alt="GitHub star history for polang233/dsh-plugin-index" width="800">
  </picture>
</a>

[Maintenance](docs/maintenance.md) · Friends: [LINUX DO](https://linux.do/t/topic/3421814)

Independent community project, not affiliated with DeepSeek. Plugins retain their authors' copyrights and licenses.
