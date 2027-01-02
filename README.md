<div align="center">

<img src="site/logo-256.png" alt="开放插件市场的鲸鱼女仆" width="180">

# 开放插件市场 · DSH 插件市场

**DeepSeek Harness（DSH）插件索引与每日插件推荐** · Open Plugin Market

[![插件](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fdshopen.org%2Findex.json&query=%24.plugins.length&label=%E6%8F%92%E4%BB%B6&color=2563eb)](https://dshopen.org/zh/)
[![索引使用量](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fstats.json&query=%24.total&label=%E7%B4%A2%E5%BC%95%E4%BD%BF%E7%94%A8%E9%87%8F&color=16a34a)](https://dshopen.org/zh/stats/)
[![今日使用](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fstats.json&query=%24.today.reads&label=%E4%BB%8A%E6%97%A5%E4%BD%BF%E7%94%A8&color=7c3aed)](https://dshopen.org/zh/stats/)
[![Star](https://img.shields.io/github/stars/polang233/dsh-plugin-index?style=flat&label=Star&color=f59e0b)](https://github.com/polang233/dsh-plugin-index/stargazers)
[![npm](https://img.shields.io/npm/v/dsh-open-market?label=npm&color=0891b2&logo=npm)](https://www.npmjs.com/package/dsh-open-market)
[![开放插件市场](https://img.shields.io/endpoint?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fbadge%2Fdsh-open-market.json&color=db2777)](https://dshopen.org/zh/plugins/dsh-open-market/)

[官网](https://dshopen.org/zh/) · [使用统计](https://dshopen.org/zh/stats/) · [提交插件](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-add.yml) · [English](README.en.md) · [日本語](README.ja.md)

[![在 Magpie 中安装](https://img.shields.io/badge/Magpie-DSH_Companion-215be0?style=for-the-badge)](https://usemagpie.ai/p/github/polang233/dsh-plugin-index)

</div>

DeepSeek Harness（DSH）的社区**插件市场**和**插件索引**，收录数百个 DSH 社区插件：工具、技能、记忆、界面、工作流应有尽有。可以作为官方「发现」的**索引源**添加，也可以安装插件，在 DSH 里获得独立的开放市场页面；还可以直接在 [dshopen.org](https://dshopen.org/zh/) 上搜索、筛选、点赞插件。

**不只看 star🌟 数** 默认推荐每 6 小时轮换，以最近增长快、更新勤、优质的插件为主，同时参考验证、下载量和 star，经典作品不会霸榜。新项目、小开发者的新作品有机会出现在首屏，被更多人看到。

## 快速使用

**方法 1：添加索引源**。在 **插件 → 实验性插件** 中打开 **自定义插件市场**，再到 **发现 → 添加索引源** 粘贴：

```text
https://dshopen.org/index.json
```

<p><img src="docs/images/add-index.webp" alt="在「发现 → 索引源」中添加 dshopen.org 的索引地址" width="49%"> <img src="docs/images/discover-list-zh.webp" alt="添加后在「发现」里浏览开放插件市场" width="49%"></p>

**方法 2：安装插件**。[`dsh-open-market`](https://www.npmjs.com/package/dsh-open-market) 会自动打开自定义插件市场并加入索引，重启 DSH 后生效。

请先启动一次 DSH 桌面版并完全退出，再用桌面版自带的 CLI 运行以下命令。npm 版 CLI 无法管理桌面版插件。

```bash
dsh plugin --profile desktop add dsh-open-market
```

它还会在「插件」页加一个 **开放市场** 标签：今日推荐、按点赞和增长排的推荐，以及全部插件。点开卡片能看详情、点赞和安装；还能把插件分组收藏，在「插件管理」里启停、更新和卸载本机插件。

![DSH「插件」页里的开放市场标签](docs/images/open-market-zh.webp)

### 鲸鱼女仆主题

开放市场自带一套可选主题，沿用 [dshopen.org](https://dshopen.org/zh/) 网站的风格：粗墨线、硬阴影、马卡龙配色，空白处还有鲸鱼女仆。侧边栏、对话、代码块、菜单、对话框和设置页都会跟着换，不改变布局。在开放市场的设置里打开「鲸鱼女仆主题」即可；浅色、深色可以单独选，默认跟随 DSH，关掉后立刻恢复原样。

<p><img src="docs/images/theme-market-zh.webp" alt="鲸鱼女仆主题下的开放市场（浅色）" width="49%"> <img src="docs/images/theme-manage-zh.webp" alt="鲸鱼女仆主题下的插件管理（深色）" width="49%"></p>

[![开放插件市场网站首页](docs/images/home-zh.webp)](https://dshopen.org/zh/)

![开放插件市场网页插件目录](docs/images/catalog-zh.webp)

## 在其他助手里找 DSH 插件

用 [大飞鱼助手](packages/magpie-dsh-companion/) 在 Magpie 里查看今日推荐和本机插件，或用 [DSH Plugin Finder](skills/dsh-plugin-finder/) 和 [MCP 服务](docs/companion.md) 在其他 Agent 里查完整目录。试试「帮我找能导出 Zotero 笔记的 DSH 插件」。关键词在本机匹配，查询不会安装插件。

Magpie 可直接从本仓库安装，按场景勾选插件、整理桌面版安装命令，或把清单交给 Agent 核对。助手自动读取桌面配置，从 dshopen.org 获取市场索引、点赞数和插件图标，在本机排除已安装的插件。网络不可用时可浏览离线精选。

```sh
magpie plugin add github:polang233/dsh-plugin-index
```

**本机插件管理** 支持启停、更新和卸载 DSH 桌面版第三方插件。若 DSH 无法启动，可以停用全部第三方插件或恢复操作前的清单与锁文件。操作前请完全退出 DSH。从 Magpie 直接打开即可，不用输入配对码。详见[本机管理与恢复说明](docs/companion.md#local-management)。

在 Magpie 资源库为 Agent 启用工具后，用 `search_dsh_plugins` 按需求查找，或用 `get_dsh_plugin` 按包名精确核对。也可以单独安装 Skill。

```sh
npx skills add polang233/dsh-plugin-index --skill dsh-plugin-finder
```

本地 [MCP 服务](https://www.npmjs.com/package/dsh-plugin-finder-mcp)需要 Node.js 24 或更高版本。在客户端选择 stdio，启动命令填 `npx -y dsh-plugin-finder-mcp`。也可以在 [skills.sh](https://www.skills.sh/polang233/dsh-plugin-index/dsh-plugin-finder) 查看 Skill 的安装说明。

远程 MCP 地址可直接填入支持 Streamable HTTP 的客户端。查询会发送到 dshopen.org，请勿输入敏感信息。

`https://mcp.dshopen.org/mcp` · [Skill & MCP](https://dshopen.org/#agents)

## 推荐与标签

| 标签 | 含义 |
| --- | --- |
| ✅ 经过验证 | 被其他插件市场的人工或源码级验证收录 |
| 已审查 | 本站审查过当前版本，见[最近一次安全审查](docs/reviews/plugin-security-review-2026-10-27.md) |
| 🔥 增长快 | 近 7 天下载量或 star 明显增长 |
| ⚡ 更新勤 | 近 30 天发版 ≥ 10 次 |
| ◷ 最近 / 本周 / 本月 / 三个月内更新 | 收录版本的发布时间 |
| ↓ 100+ … 10万+ | npm 近 30 天下载量，共 7 档 |
| ♥ 点赞 | 在网站或开放市场标签里点赞或安装，每人每天每个插件计一次；低于 50 赞不衰减，达到 50 后每 3 天减 1%，向下取整且至少减 1 |

**默认排序**每周按权重选出约 280 个候选，每 6 小时轮换首页前十；本周展示过的往后排，下周的候选至少 40% 是上周没进过的。**⊙ 智能推荐**同样每 6 小时换一批，以随机轮换为主，少量参考最近更新和增长，并在首页前十留 3 个位置给近 10 天新收录的插件。**⚄ 随机资源**每天独立打乱。索引每 6 小时构建一次，轮换按 UTC+8 时间的自然日计算。算法与曝光记录见 [指标说明](docs/market-display.md)。

## 作者作品页与分享

[插件作者目录](https://dshopen.org/zh/authors/)支持搜索账号和包名。每个 GitHub 或 Gitee 源码账号都有自己的作品页，展示收录插件、当前点赞、本期推荐和数据完整时的近 30 天 npm 下载量。可以复制作品页链接，分享全部作品。

在作品页点击「制作徽章和宣传卡」，选择点赞数、收录状态等动态徽章，勾选「附带安装说明」后复制 Markdown。有对应记录的插件还可选择版本审查、本期推荐和增长快。点击「生成宣传卡」可以直接复制图片或保存 1080 × 1350 的 PNG，扫码即可查看安装步骤。

## 提交插件

[填写收录申请](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-add.yml)：需要公开源码、可安装的 npm 版本和明确的许可证（经确认也可用固定 Git 提交，见[贡献指南](.github/CONTRIBUTING.md)），有自己的 Logo 和完善描述的优先审核。

更新插件请回复原 Issue（已关闭也可以），无法回复时用[更新与复核](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-update.yml)，无需提 PR。要下架请[填写下架申请](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-remove.yml)。

手动添加点赞徽章时，把 `dsh-pet` 换成你的包名。对于 `@scope/name` 这样的包，建议从插件详情页直接复制 Markdown，避免手动编码链接。

```md
[![开放插件市场](https://img.shields.io/endpoint?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fbadge%2Fdsh-pet.json)](https://dshopen.org/zh/plugins/dsh-pet/)
```

[![开放插件市场](https://img.shields.io/endpoint?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fbadge%2Fdsh-pet.json)](https://dshopen.org/zh/plugins/dsh-pet/)

## 别吝啬你的 star ⭐

star🌟是开发者最直接的鼓励，也是这里的推荐参考之一。用到哪个插件很好用，就去它的仓库点个 star🌟 吧！没准下一个 star🌟 就是别人点给你的。

<a href="https://www.star-history.com/#polang233/dsh-plugin-index&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=polang233/dsh-plugin-index&amp;type=Date&amp;theme=dark">
    <img src="https://api.star-history.com/svg?repos=polang233/dsh-plugin-index&amp;type=Date" alt="polang233/dsh-plugin-index 的 GitHub Star 数趋势" width="800">
  </picture>
</a>

[维护说明](docs/maintenance.zh-CN.md) · 友情链接：[LINUX DO](https://linux.do/t/topic/3421814)

独立社区项目，与 DeepSeek 官方无隶属关系。各插件的版权和许可证归原作者所有。
