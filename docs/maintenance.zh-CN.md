# 维护与部署

[English](maintenance.md)

## 使用统计

**索引使用量**是 DSH 读取索引的总次数，每次在「发现」里打开或刷新这个市场都会读取一次（DSH 会缓存约 10 分钟）；**今日使用**是今天的次数。读取者按「IP + 浏览器标识」的加盐哈希按天去重，不保存 IP，明细见 [stats.json](https://dshopen.polang.workers.dev/stats.json)。只统计 dshopen.org，旧的 github.io 地址无法统计。

## 目录结构

```text
data/       收录列表 sources.json 与发布者身份 publishers.json
scripts/    索引、指标、推荐和网站的生成脚本
packages/   dsh-open-market 插件
site/       网站样式与品牌素材
public/     发布到 EdgeOne、Cloudflare 和 GitHub Pages 的构建产物
cloudflare/ 源站 Worker 和共享使用量接口
edgeone/    dshopen.org 主站网关
docs/       维护说明、指标说明、核查记录
test/       单元测试与浏览器测试
```

## 构建与测试

需要 Node.js 24+ 和 pnpm 11。

日常收录、固定版本升级和维护修正按以下流程处理：

1. 本地只检查本次改动条目的来源、版本、归档哈希、包清单、补丁和入口文件、许可证及下架名单。批量收录使用下文的 `preview-submissions.mjs`，仅下载待收录条目的归档。脚本或页面改动只运行相关的定向检查或局部预览。
2. 检查 `git diff` 和 `git diff --check`，提交来源配置、文案及必要的复核记录后推送。本地不要求全量下载插件、刷新全站指标、重建索引或更新 `public/` 快照。
3. 由 GitHub Actions 的 **Check and publish index** 工作流执行全量单元测试、构建、官方格式校验和浏览器测试。PR 只检查，`main` 分支通过检查后发布生成产物。
4. CI 失败时先查看 Actions 日志，再针对失败条目或相关代码修正并推送，由 Actions 重新验证。

以下为 Actions 中的全量检查命令，供查阅，不是本地提交前的必跑步骤：

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
pnpm build
pnpm validate
pnpm exec playwright install --with-deps chromium
pnpm test:browser
```

需要在本地复现浏览器测试失败时，可设置 `BROWSER_EXECUTABLE` 为已有 Chrome 或 Chromium 的路径，省去下载。浏览器测试会自动启动和关闭本地预览服务。

- `data/sources.json`：收录列表、中英文介绍和分类。
- `scripts/lib.mjs`：发布源和归档检查、兼容范围、索引生成。
- `scripts/site.mjs` 与 `site/`：英文（`/`）、简体中文（`/zh/`）、繁体中文（`/zh-tw/`）、日文（`/ja/`）和韩文（`/ko/`）网站。每种语言都有首页、使用统计页（`stats/`）和每个插件的独立页面（`plugins/<包名>/`）。繁体页面由简体页面经 OpenCC 台湾用语转换生成；用 `ui()` 标出的 DSH 菜单名称保持简体，因为 DSH 界面本身就是这样显示的。日文和韩文在 `COPY` 里有自己的界面文案和分类名，但索引只有英文和中文的插件描述，所以这两种语言的页面显示英文描述、英文版 DSH 截图和 DSH 英文界面的菜单名。它们只有首页和统计页：插件卡片和点赞排行链接到英文插件页，插件页的 hreflang 只列英文和中文，sitemap 和 IndexNow 清单里也没有日文、韩文插件页地址。插件页面每次构建重新生成，不提交到仓库。
- `public/index.json`：DSH 格式 1 索引。
- `public/status.json`：生成时间和逐包检查记录。

仅修改页面时运行 `pnpm build:site`，再用 `pnpm preview` 访问 `http://127.0.0.1:4173/dsh-plugin-index/`。

仅刷新指标、市场名称和作者身份时运行 `pnpm build:metadata`。它保留已检查的包版本与原始包检查时间；收录列表或固定版本改变后，由 GitHub Actions 执行完整构建。`publishers.json` 记录身份依据，`public/downloads.json` 与 `public/display.json` 记录下载数据和 DSH 展示内容。指标含义与客户端限制见[市场指标与身份标签](market-display.md)。

## 更新收录

新增、替换和升级都要看一遍实际发布的代码：凭据和外发数据、接口认证、命令和文件操作、出错时怎么处理。作者常见的问题列在[贡献指南](../.github/CONTRIBUTING.md#常见退回原因--common-reasons-for-changes)里，退回时可以直接指过去。

按风险决定怎么处理：

- **退回修改**：凭据可能泄露、能绕过审批或提升权限、能写出工作区、未认证就能改代理或证书、会触发计费，或者接口连 Host/Origin 检查都没有。
- **收录并在简介里提醒**：只差一步的低风险问题，例如本机接口已经检查 Host/Origin、只是还没接入宿主认证，或者是不涉及安全的功能 bug。提醒写在 `data/sources.json` 的中英文简介末尾，作者修好后复核并删掉提醒。
- **不收录**：用途本身不合适，例如绕过模型安全限制。

插件收录与更新走 Issue。检查开放和已关闭帖的新评论及编辑，按插件合并处理。同一插件多次提交时，沿用已有材料，只在最新请求中引导一次。按作者明确指定的替代版本重新核对，保留其他仍有效的改动。仅修改插件条目的 PR 请引导至原帖，无法回复时使用 `[plugin-update]`。涉及项目代码或文档的改进仍按 PR 审查。

回复简短、礼貌、带一个表情，中文投稿用中文，其他用英文。例如：`感谢投稿 🎉 检查通过，下一次更新后上架。`；退回时一两句说清要改什么，`再复核` 即可，不用解释审查流程。仅对等待补件的投稿，从维护者最后一次请求补件起满 14 天，核对作者后续评论和编辑，仍无回应时可先关闭，说明回复原帖即可继续。收录推送后关闭对应 issue。

通过后在 `data/maintainer-reviews.json` 添加具体版本、SHA-512、仓库、来源、日期、核查范围和记录路径。Git 还需完整提交。`package` 用于早期包结构核查，`static-security` 用于加入静态安全审查后的通过项；不要把历史核查升级成未做过的审计。版本或归档字节不匹配时自动失去本站标签，其他平台的审查依据独立保留。详见[标签说明](market-display.md)。

公开记录路径统一使用 `docs/reviews/review-policy.md`。逐条 Issue 的详细笔记、证据、回复草稿及历史批次记录保存在被忽略的 `.local/` 目录，不提交逐日投稿日志。维护流程引用的具体来源证明和文案复核文件继续保留。

批量收录可先将 issue、包名和回复草稿记录为 `schema: 1`、`entries: [{issue, name, replyLanguage, reply}]` 的 JSON。运行 `node scripts/preview-submissions.mjs <复核记录.json>`，仅检查这批发布归档并生成 `.local/submission-preview/` 下的索引、证据和回复预览，不安装插件、不改写已发布快照、不发评论。

未指定 `version` 时跟踪 npm `latest`，索引每 6 小时构建一次；指定后固定为该版本。仓库核查和大包预算会固定版本，运行 `pnpm check:pins` 可列出已落后于 npm `latest` 的固定条目，需重新核查后升级。生成器最多并发读取四个来源，并重试临时网络错误。npm 包下载限于公共 npm registry，固定 Git 来源仅使用下文的 GitHub 提交归档；审核仓库图片使用独立的图标读取边界，不执行被收录插件的代码。全部来源与官方校验器通过后才允许发布。

目前每个插件提供一个版本。兼容范围来自 `engines.dsh`，缺失时取 DSH peer dependencies 的交集。没有约束表示作者未声明范围，不代表已验证兼容。

归档检查同时验证客户端入口：检查 `exports["./client"]` 的运行文件，支持条件导出和通配符，跳过 `types` 声明分支。声明 `dsh.client` 的旧式包没有 `exports` 时，检查 `client` 子路径；有 `exports` 却未开放该子路径，或运行文件缺失时拒绝该版本。检查记录用 `clientEntries` 列出文件，并标记 `client-entry-present`。这项检查由收录预览和 Actions 构建共用，不安装或执行插件。

完整构建会读取上一次已发布的 `index.json` 和 `status.json`。单个插件检查失败时不再阻塞整站：超时、网络错误、HTTP 429/5xx 或新版本超出归档上限时保留上次发布的版本和图标；已撤包、弃用、被 npm 下架或身份、哈希不符时移出索引。两种情况都写入 `status.json` 的 `failures`，记录开始失败的时间，构建日志也会给出警告。同时失败超过 10 个或 5% 时仍中止构建，按系统性问题处理。

定时构建之后，`maintenance` 任务运行 `node scripts/check-pins.mjs --issue`，把失败的插件和落后于上游的固定条目（npm 版本与 Git 来源）汇总到同一个 issue「Index maintenance: pinned entries and failing packages」，连续失败 7 天以上的标为 **[long]**；问题都处理完后自动关闭该 issue。撤回或停止维护的插件仍需通过修改收录列表移除。

## 固定 Git 来源

经维护者确认的 Git 条目通过 `source` 声明固定 GitHub 仓库、完整提交 SHA、源码归档 SHA-512 和发行时间，并固定 `version`。插件位于仓库子目录时，用可选的 `source.path` 指定相对路径；该目录须包含完整的可安装插件。生成器从 `codeload.github.com` 下载该提交的归档，禁止重定向，沿用下载与解压预算，检查指定目录的包名、版本、补丁和入口文件。安装源写为官方 `git` 类型，DSH 按固定提交安装同一目录；审查记录也绑定目录。Git 条目不请求 npm 下载量，也不生成 npm 发版活跃数据。升级需要重新核查提交与哈希。不执行插件安装或生命周期脚本。

GitHub Release 附件可作为额外下载渠道，但当前官方市场索引不能直接使用 Release 附件地址。只有 Release 产物的插件需另提供可安装的 npm 包或固定 Git 目录，才能收录。

### dsh-open-market 发版

每次发布插件新版本时，在 `packages/dsh-open-market/CHANGELOG.md` 增加对应版本的简短说明，并照常发布 npm。然后在仓库根目录运行 `python scripts/prepare-open-market-release.py .local/open-market-release`：脚本下载 npm 已发布的归档，核对 SHA-512，并将每个发布文件与包元数据中的 `gitHead` 提交逐一比较。它只在本地生成附件和说明，并打印版本、建议标签和提交，不会自动发布。

确认生成内容后，以打印的标签和提交创建 GitHub Release，并附上生成的 `.tgz`。默认安装来源仍为 npm；Release 和标签需要手动发布。

## 作者下架

作者通过 `[plugin-remove]` issue 申请下架。确认申请人是 npm 维护者或源码仓库所有者后，从 `data/sources.json` 删除条目，并在 `data/withdrawn.json` 记录 `{name, repository, requestedBy, requestedAt, request}`，`request` 为申请链接。推送后由 GitHub Actions 重新生成 `public/`。

`pnpm build` 与 `preview-submissions.mjs` 遇到下架名单中的包会直接失败，`review-candidates.mjs` 会把它们记为 `stage: "withdrawn"` 并跳过下载与检查，单元测试也会核对收录列表中没有已下架的包。只有作者本人再次申请收录时，才从下架名单删除记录。

## 经核查的源码补充

发布包缺少 `repository` 时，维护者只有在确认该 npm 归档与上游发行对应后，才能添加 `repositoryReview`。条目必须固定 `version`，核查记录绑定相同版本、npm SHA-512、规范 GitHub 地址和不可变源码提交。版本或哈希变化、发布包声明的仓库冲突都会让构建失败。`status.json` 用 `repositorySource: "review"` 与 `"package"` 区分来源，并链接核查的源码清单。这类插件升级需要重新核查，不自动跟随 `latest`。

首个条目的[Taskboard 来源记录](reviews/taskboard-review.md)包含 npm 与 GitHub 发行资产的相同哈希。

## 经核查的大包预算

普通下载时限为每次 30 秒，完整 tar 解压流上限为 100 MiB。大型包只有固定版本并匹配 npm 完整性哈希，才能声明 `archiveReview`，最多使用每次 120 秒和 256 MiB。下载总共最多尝试三次。压缩下载仍限 64 MiB；包清单和单条 tar 扩展元数据均限 1 MiB；包括 PAX/GNU 扩展头在内最多 20,000 条目。解压字节预算包含头部、元数据、对齐及尾部内容。解析器只保留清单、文件名与受限显示文件，不落盘解包。`status.json` 各包的 `archive` 字段同时记录声明载荷 `unpackedBytes` 和完整解压流 `decodedBytes`。

[Univer Office 归档核查](reviews/univer-archive-review.md)记录实测大小和预算；版本或哈希变化需要重新核查。

## 插件图标与本地化

构建读取已通过 SHA-512 校验的发布包，从清单的 `icon` 或导出的 `./icon` 查找 SVG、PNG、JPEG 或 WebP，最多 256 KiB。图片保存在 `public/icons/`，以内容哈希命名；官方 `icon` 字段使用相对路径，DSH 按索引地址解析。网页使用同一图片。没有图标时显示名称首字，缺失、过大或不支持的图标记入 `status.json` 的 `display.warnings`。

维护者可通过 `iconReview: {commit, path, sha256, normalization?}` 明确选用发布清单所声明 GitHub 仓库中的作品。不写 `version` 和 `integrity` 时条目继续跟随 npm `latest`：每次构建都核对当前版本仍声明同一 GitHub 仓库，作品本身由提交和哈希固定。确需绑定某个发布包时，可同时写入 `version`、`integrity` 并固定条目 `version`。`commit` 为完整的 40 位小写提交 SHA，`path` 为仓库根目录下的相对作品路径，`sha256` 对应原始文件字节。构建只根据该仓库和提交生成不可变的 `raw.githubusercontent.com` 地址，禁止自定义 URL、重定向、路径穿越、主动 SVG 内容及外部资源，并沿用包内图片的 256 KiB 限制和格式检查。审核记录不匹配会中止构建。显式审核图标优先于可用的包内图标；`display.publishedIcon` 保留包内图标证据，`display.icon` 记录 `source: "reviewed-repository"`、固定源码地址、原始哈希和审核内容。该例外不改变 npm 下载地址限制。

只有显式设置 `normalization: "remove-xml-comments"` 才会移除审核 SVG 的 XML 注释，否则保留原始字节。构建先检查原始哈希，再按处理后的字节生成图片路径与最终 `sha256`。版本或完整性哈希变化需要重新审核；构建不从本地审核页或调研目录读取图片。

作者提供的 `locale/en.json` 和同目录中文文件用于名称与介绍；`data/sources.json` 中的编辑文案优先。归档读取只额外保留这些受限文件，不解包、不执行插件。除显式审核的 XML 注释处理外，源图片保持原样；SVG 必须是无外部资源和主动内容的图片。

本地预览端口被占用时，可为预览和浏览器测试同时设置 `DSH_INDEX_PREVIEW_PORT`。

## GitHub star

每次构建对同一仓库只请求一次 GitHub 公开 API，并生成 `public/github.json`，记录准确的 star 数、获取时间和最近推送时间。计数同时写入官方索引的 `github-stars` 排序字段，DSH 内也可以据此排序。

GitHub Actions 使用只读 `GITHUB_TOKEN`。本地可设置 `GITHUB_TOKEN` 或 `GH_TOKEN`，未设置时使用 GitHub 的匿名限额。凭据只用于 `api.github.com` 请求，不写入快照，浏览器也不直接请求 GitHub API。

请求失败时，最多保留七天内成功获取的计数，保留原始时间并标为 `stale`；超过七天或从未获取的计数标为 `unavailable`，不显示为 0。非 GitHub 仓库不提供 GitHub star。Actions 会跨构建保存 `.cache/github.json`，仓库中的公开快照作为备用。Star 反映仓库关注度，不代表测试覆盖率或插件质量。

## GitHub Pages

1. 在 **Settings → Pages** 中选择 **GitHub Actions**。
2. 设置仓库变量 `PUBLISH_INDEX=true`。
3. 在 `main` 分支运行 **Check and publish index**。

工作流先运行单元测试、构建目录、使用 Chromium 检查五种语言的网站、插件页面和统计页并校验官方格式，再上传 Pages 产物。部署后核对完整收录集合、逐包检查记录、五种语言的首页、英文和中文的插件页面、所有引用图标的内容哈希与项目品牌图片，全部请求禁止重定向。PR 不触发部署。

构建任务使用 Playwright 官方的 Ubuntu 24.04 容器，浏览器、运行库和字体已预装，省去每轮从 apt 和浏览器 CDN 安装的步骤；全量包检查和浏览器测试照常执行。容器标签的版本需与 `package.json` 中的 `@playwright/test` 一致，升级依赖时一并更新 `.github/workflows/publish.yml`。

定时任务每六小时触发，GitHub 可能延迟任务或暂停不活跃仓库的计划；实际更新时间以线上 `status.json` 为准。定时任务直接部署产物，不自动提交代码；仓库内快照由维护者随改动提交。

仅修改 `README*.md`、`docs/` 或 `.github/` 顶层 Markdown 文档时，推送和 PR 不触发完整构建与部署。定时任务和手动运行照常执行；同次提交包含收录、脚本、网站素材或工作流修改时，仍执行完整流程。

DSH 默认缓存十分钟。公开地址是 `https://dshopen.org/index.json`；以后如果要换地址，要同时更新网站地址、canonical 元数据、sitemap、复制按钮目标和文档，再校验最终 JSON 地址。

## 检查范围

每个版本检查 SHA-512、包名与版本、组合包补丁及声明的 `main` 文件；记录源码地址、声明的许可证和安装生命周期脚本名称。不检查所有补丁引用、不解析完整依赖、不执行安装，也不做代码审计。

官方校验器固定为 `@deepseek-ai/dsh-plugin-market-index@0.2.1-rc.2`。升级时应重新运行测试，并在目标 DSH 版本中验证接入。协议细节见[官方格式说明](https://deepseek-harness.github.io/deepseek-harness/en/guide/plugin-market)和[参考生成器](https://github.com/deepseek-ai/deepseek-harness/tree/master/apps/plugin-market-generator)。

## 部署与验收

**Check and publish index** 工作流分三步部署。

1. 部署读取计数和调度 Worker，再部署并校验 Cloudflare 源站。
2. 设置 `PUBLISH_INDEX=true` 后发布 GitHub Pages，核对镜像索引与 Cloudflare 源站是否一致。
3. 设置 `PUBLISH_EDGEONE=true` 后，镜像检查通过才发布 EdgeOne。先通过 `network-probe.dshopen.org` 校验发布产物，再检查主站 `dshopen.org`。

分别验收源站和主站。用 `index.json` 核对改动条目的版本和来源，再用 `status.json` 核对构建时间和 SHA-512。

```sh
pnpm check:published https://dshopen.polang.workers.dev/index.json
pnpm check:published https://dshopen.org/index.json
```

## 读取统计

读取次数记在 D1 的 `dshopen-stats`。Worker 自己统计时跳过 `dshopen-check`。网站通常先通过 EdgeOne 读取统计、点赞数和项目 Star，再尝试 Cloudflare Worker。每次完整构建会检查一次 `/api/network-health`，只有收到明确说明边缘函数配额耗尽的 HTML 429，才会让该版本的自动读取直接走 Worker。配额恢复后的下一次正常构建会恢复原顺序。Worker 无法访问或超过 5 秒未响应时，页面可用发布时的 `stats.json`、`likes.json` 或 `stars.json`，数据可能滞后。点赞写入仍优先走签名网关。README 和详情页生成的徽章都直接读取 Worker。

网站的首页、统计卡片、每日趋势和地区分布均显示加载次数。EdgeOne 的汇总数据无法用于去重，API 中保留的 `readers` 字段只覆盖 Worker 直接统计的请求，不能用来估算全站人数。

EdgeOne 上的 `index.json` 是静态文件，因为每次读取都跑边缘函数会用完 Makers 免费版的 CPU 配额。这部分读取改从 EdgeOne 的请求分析里复制：`dshopen-read-counter` Worker 调用 `DescribeTopL7AnalysisData`，按国家查询 `dshopen.org` 上 `/index.json` 成功（200 或 304）的加载次数，每次查一个 UTC 小时。每 15 分钟查最近 2 小时，每轮构建查最近 24 小时（免费版只能查最近 24 小时）。小时数据存在 `edgeone_hours`，再通过单独的水位表 `edgeone_sync` 累加到 `reads` 和 `countries`。这些加载没有用户数，用户数只来自 Worker 自己收到的读取。

复制需要一把只能读这项分析数据的腾讯云 API 密钥：在 CAM 新建只允许编程访问的子用户，绑定下面这条只放行该接口的自定义策略，再把密钥存成 Worker secret。没有配置时会跳过复制。

```json
{"version":"2.0","statement":[{"effect":"allow","action":["teo:DescribeTopL7AnalysisData"],"resource":["*"]}]}
```

```sh
npx wrangler secret put EDGEONE_SECRET_ID --config cloudflare/read-counter.wrangler.jsonc
npx wrangler secret put EDGEONE_SECRET_KEY --config cloudflare/read-counter.wrangler.jsonc
```

`stats.json` 还按 Cloudflare 的两位国家或地区代号（`countries`）记录每天的加载次数和用户数，统计页按联合国地理分区汇总，并按联合国用法显示名称（如「中国香港」「中国台湾」）。需要先在 D1 里建好 `countries` 表才会有国家数据；没有这张表时 Worker 照常统计总数。首次部署、以及 `cloudflare/schema.sql` 变更后运行一次：

```sh
npx wrangler d1 execute dshopen-stats --remote --file cloudflare/schema.sql
```

配置分析 Token 后，国家和地区分布改为读取 Cloudflare 自带的流量分析：`/index.json` 近 30 天按国家的加载次数（抽样统计，缓存一小时），上线以来的数据可以直接看到。用户数始终来自 D1。在 Cloudflare 创建自定义 API Token，权限只给 `dshopen.org` 这个 zone 的 **Zone → Analytics → Read**，再从 zone 的 Overview 页复制 Zone ID，把两者存为 Worker 密钥（CI 上传的新版本会沿用）：

```sh
npx wrangler secret put CF_ANALYTICS_TOKEN --config cloudflare/wrangler.jsonc
npx wrangler secret put CF_ZONE_ID --config cloudflare/wrangler.jsonc
```

之后 `stats.json` 会显示 `countries.source: "cloudflare"` 和 `metric: "reads"`。查询失败时 Worker 会记录错误，并退回自己的 D1 统计（`source: "d1"`，`metric: "readers"`）。

## 点赞

Worker 同时提供点赞接口，供 `dsh-open-market` 插件的「开放市场」标签页使用：

- `GET /likes.json`：每个插件当前的点赞数（已扣除衰减，只列出大于 0 的），缓存 60 秒。
- `POST /api/like`：请求体 `{name, source}`，`source` 为 `like`（点赞）或 `install`（安装视同点赞）。

规则：每人每天对同一个插件只计一次，点赞和安装共用这一次；每人每天最多 100 次；按每天加盐的地址哈希去重，IPv6 按 /64 网段合并，不保存原始地址。自 2026-11-09 UTC 起，低于 50 赞不衰减；达到 50 后，每满 3 天减去当前赞数的 1%，向下取整且至少减 1，降到 50 以下就停止。有效新赞把赞数补回 50 时，从当天 UTC 日期重新计时。切换前的周期沿用每 3 天减 1，读取和有效点赞时按日期惰性结算。不在当前 `index.json` 里的包名一律拒绝。点赞表 `likes` 与每日去重表 `like_votes` 也在 `cloudflare/schema.sql` 里，部署前运行上面的 `d1 execute` 建表。插件中的点赞为匿名计数，始终开启。

## 搜索引擎收录

`sitemap.xml` 列出英文、简体和繁体的全部页面，以及日文、韩文的首页和统计页，并带 `hreflang` 对应关系（`zh-TW` 和 `zh-HK` 指向繁体页面）。在 Google Search Console 和 Bing Webmaster Tools 各提交一次 `https://dshopen.org/sitemap.xml`。

英文、简体和繁体的 `plugins/` 分类目录在 HTML 中直接链接全部详情页，不依赖首页的加载按钮。站点地图省略没有可靠修改时间的 `lastmod`。主站发布检查会核对 robots.txt、IndexNow 验证文件、站点地图和三份静态目录。

IndexNow 在 EdgeOne 发布检查通过后运行。Actions 缓存上一次 IndexNow 接受的 `page-versions.json`。每次提交内容指纹变化的页面，以及首页和统计页。提交失败不影响发布，下一次仍会尝试未提交的变化。缓存缺失时先用部署前的在线清单作基准，两者均不可用才全量提交。Google 不使用 IndexNow。

### Search for Agents

[搜索入口](https://search.dshopen.org/)由独立的 `dshopen-search` Worker 提供。主站仍由 EdgeOne 服务，各语言网页通过 `agent:endpoint` 声明检索地址。全站共用每天 10 次查询额度，按 UTC 日期重置。查询前先预扣一次，调用失败也计入，额度耗尽时返回 429。不要另开会绕过计数的公共接口。

每 10 分钟唤醒协调器检查时间，正常情况下每 6 小时同步一次。通过服务绑定读取已发布的 `index.json`，使用 `dshopen-check` 避免计入加载次数。每个在架插件对应一份中英文 Markdown。仅上传新增、变化、缺失或索引出错的文件，忽略 Star 数和排序变化。只删除有匹配上传记录的下架文件。目录异常缩小时保留上次可用数据。同步按批次执行。上传后每隔约 4 分钟核对一次 Cloudflare 的处理结果，最多复核 3 轮。仅当全部文档已编入索引且没有待处理的变动时，状态才会变为 `complete`。

[同步状态](https://search.dshopen.org/status.json)中的 `reservedUnits` 是本服务按 UTC 自然月计算的保守预算。每次上传按 UTF-8 字节数加 64 预扣，单份最长 2048 字节，每月最多 200 万预算单位。上传失败也不退还。达到上限后暂停上传，后续同步会重新检查预算。实际[计费](https://developers.cloudflare.com/ai-search/platform/limits-pricing/)按解析分块后的 token 数计算，额度由整个账户共享。保留现有 `pilot` 对象名称，避免部署时重置计数。原始查询词不写入计数表。

站点发布流程更新发现标签和数据源。单独部署搜索服务时，在仓库根目录运行 `npx -y wrangler@4.173.1 deploy --config cloudflare/search.wrangler.jsonc`，保留 `dshopen-plugins` 实例和主站服务绑定。可查看状态并用下面的命令检索。只有检索占用查询额度。

```sh
curl -fsS https://search.dshopen.org/status.json
curl -fsSG https://search.dshopen.org/.well-known/search --data-urlencode 'q=dsh-cron'
```

## 图片

原图放在 `site/originals/` 和 `docs/images/originals/`，网站和 README 实际加载的是同名的无损 WebP（按显示尺寸缩放）。替换或新增原图后运行 `node scripts/optimize-images.mjs` 重新生成（需要 `sharp`，可用 `npm i --no-save sharp` 临时安装）。

`site/originals/logo.png` 是品牌原图。运行 `node scripts/optimize-images.mjs logo`，统一导出 720px 无损 WebP、256px PNG、180px Apple 图标、96px favicon、含 16/32/48px 帧的 ICO 和 DSH 插件包图标，同时裁出人物头像，生成目录里的 192px 默认头像 `placeholder-whale.webp`。原图和导出图的 `-old` 后缀文件作为备份保留，压缩脚本会跳过它们。

更换 Logo 后，从本地页面重新导出中英文 README 的首页、目录截图，以及三张 1200×630 分享图（英文、简体、繁体）。截图脚本需要 Playwright Chromium，或通过 `BROWSER_EXECUTABLE` 指定浏览器路径；同时需要 `sharp`，也可用 `SHARP_PATH` 指定其模块入口：

```sh
pnpm build:site
node scripts/capture-brand-images.mjs
node scripts/optimize-images.mjs home-en home-zh catalog-en catalog-zh
pnpm build:site
```

## 收录日期

`public/added.json` 记录每个插件首次进入索引的日期（UTC），网站的「最近更新」排序取发布日期与收录日期中较晚的一个，新收录的插件也会排在前面。完整构建优先读取 GitHub Pages 上已发布的记录，失败时读取本地快照，已有日期保持不变，新出现的包记为构建当天。移除后再收录的包按重新收录日期计算。2026-10-19 之前的记录来自 `data/sources.json` 的 Git 历史，因此首批插件日期相同。

## 每日推荐轮换

`public/recommendations.json` 随索引一同发布，保存每周候选池和近 14 天前十曝光记录。完整构建和指标刷新优先读取 GitHub Pages 已发布快照，失败时读取本地公开快照；不将尚未部署的记录写入 CI 缓存。规则见 [指标说明](market-display.md)。只重排本地已校验版本可运行 `pnpm build:recommendations`，新收录或版本变化由 GitHub Actions 完整构建。运行 `pnpm preview:recommendations` 可生成 `.local/recommendation-preview.json` 查看连续 14 天的两组首屏名单。

## 文案与品牌名称

收录文案以 `data/sources.json` 为准。品牌身份记录在 `data/brand-names.json`，构建时检查中英文名称保留原名；作者提供的中文别名可并列展示。审核记录见 [2026-10-20 文案复核](reviews/localization-2026-10-20.md)。

写简介时：

- 品牌和产品名照作者的写法和大小写，例如 DeepSeek Bot、Flowglass、Pharos。作者给了正式中文名可以用，或与原名并列；没有就保留原文，不要拿功能概括代替名字。普通功能名可以自然翻译。
- 说清楚做什么、需要什么环境、有什么重要限制。术语放进具体语境里写，例如「权限提升审批」「沙箱外执行」，不要逐词直译，也不要写出原说明里没有的能力或保证。
- 拿不准名字时，看作者的 README、包里的语言文件或清单。

仅改名称和描述时运行 `pnpm build:copy`。它更新 `public/index.json`、`public/display.json` 和双语网页，保留包版本、校验时间、指标、排序和推荐曝光记录，不访问网络。尚未写入公开快照的新收录会列在输出中，等待 GitHub Actions 完整构建。

结构化复核记录可用 `node scripts/apply-copy-review.mjs docs/reviews/localization-2026-10-20.json` 重放。重复执行不重复修改；源文案已被其他改动修改时会停止，要求重新复核。
