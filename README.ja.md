<div align="center">

<img src="site/logo-256.png" alt="Open Plugin Market のクジラメイド" width="180">

# Open Plugin Market · DSH プラグインマーケット

**DeepSeek Harness（DSH）のプラグインインデックスと毎日のおすすめ**

[![プラグイン](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fdshopen.org%2Findex.json&query=%24.plugins.length&label=%E3%83%97%E3%83%A9%E3%82%B0%E3%82%A4%E3%83%B3&color=2563eb)](https://dshopen.org/ja/)
[![インデックス利用数](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fstats.json&query=%24.total&label=%E3%82%A4%E3%83%B3%E3%83%87%E3%83%83%E3%82%AF%E3%82%B9%E5%88%A9%E7%94%A8%E6%95%B0&color=16a34a)](https://dshopen.org/ja/stats/)
[![今日の利用](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fstats.json&query=%24.today.reads&label=%E4%BB%8A%E6%97%A5%E3%81%AE%E5%88%A9%E7%94%A8&color=7c3aed)](https://dshopen.org/ja/stats/)
[![スター](https://img.shields.io/github/stars/polang233/dsh-plugin-index?style=flat&label=%E3%82%B9%E3%82%BF%E3%83%BC&color=f59e0b)](https://github.com/polang233/dsh-plugin-index/stargazers)
[![npm](https://img.shields.io/npm/v/dsh-open-market?label=npm&color=0891b2&logo=npm)](https://www.npmjs.com/package/dsh-open-market)
[![Open Plugin Market](https://img.shields.io/endpoint?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fbadge%2Fdsh-open-market.json%3Flang%3Den&color=db2777)](https://dshopen.org/plugins/dsh-open-market/)

[ウェブサイト](https://dshopen.org/ja/) · [利用統計](https://dshopen.org/ja/stats/) · [プラグインを掲載する](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-add.yml) · [简体中文](README.md) · [English](README.en.md)

[![Magpie でインストール](https://img.shields.io/badge/Magpie-DSH_Companion-215be0?style=for-the-badge)](https://usemagpie.ai/p/github/polang233/dsh-plugin-index)

</div>

DeepSeek Harness（DSH）のコミュニティ**プラグインマーケット**兼**プラグインインデックス**です。ツール、スキル、メモリ、UI、ワークフローなど数百のコミュニティプラグインを掲載しています。公式の Discover タブに**インデックスソース**として追加するか、プラグインを入れて DSH 内に専用の Open Market ページを開くか、[dshopen.org](https://dshopen.org/ja/) で検索・絞り込み・いいねができます。

**スター数だけでは決めません。** 標準のおすすめは 6 時間ごとに入れ替わり、伸びが速く、活発に更新され、本当に役立つプラグインを先に表示します。検証、ダウンロード数、スターは補助的な指標です。定番のプラグインが一覧を独占しないので、新しいプロジェクトや初めての作者のプラグインにも最初の画面に載り、多くの人に届くチャンスがあります。

## AI アシスタントと連携

ローカルで検索するには、Node.js 24 以降を用意し、stdio の起動コマンドに `npx -y dsh-plugin-finder-mcp` を指定してください。詳しくは [npm](https://www.npmjs.com/package/dsh-plugin-finder-mcp) と [skills.sh](https://www.skills.sh/polang233/dsh-plugin-index/dsh-plugin-finder) をご覧ください。

Streamable HTTP 対応のクライアントに以下の URL を入力してください。検索語は dshopen.org に送られます。機密情報を入力しないでください。

`https://mcp.dshopen.org/mcp` · [Skill & MCP](https://dshopen.org/#agents)

## はじめかた

**方法 1：インデックスソースを追加する。** **Plugins → Experimental plugins** で **Custom plugin markets** をオンにし、**Discover → Add index source** で次の URL を貼り付けます。

```text
https://dshopen.org/index.json
```

<p><img src="docs/images/add-index.webp" alt="Discover → Index sources に dshopen.org のインデックス URL を追加する画面" width="49%"> <img src="docs/images/discover-list-en.webp" alt="追加後に Discover で Open Plugin Market を閲覧する画面" width="49%"></p>

**方法 2：プラグインを入れる。** 次のコマンドを実行すると、[`dsh-open-market`](https://www.npmjs.com/package/dsh-open-market) が Custom plugin markets をオンにしてインデックスを追加します。DSH の次回起動から有効になります。

```bash
dsh plugin --profile desktop add dsh-open-market
```

Plugins ページには **Open Market** タブも加わります。今日のおすすめ、いいね順と伸び順のランキング、全カタログを表示します。カードを開くと詳細、いいね、インストールができ、プラグインをグループ分けしたお気に入りに保存できます。ローカルのプラグインは **Manage plugins** から有効化、更新、アンインストールできます。

![DSH の Plugins ページにある Open Market タブ](docs/images/open-market-en.webp)

### クジラメイドテーマ

Open Market には、[dshopen.org](https://dshopen.org/ja/) のデザインに合わせたテーマも付いています（任意）。太い線画、くっきりした影、マカロンカラー、余白にはクジラメイド。サイドバー、会話、コードブロック、メニュー、ダイアログ、設定に適用され、レイアウトは変えません。Open Market の設定で **Whale Maid theme** をオンにしてください。ライトとダークは個別に選ぶか DSH に合わせられ（既定は DSH に合わせる）、オフにするとすぐに元の DSH に戻ります。

<p><img src="docs/images/theme-market-en.webp" alt="クジラメイドテーマ（ライト）の Open Market" width="49%"> <img src="docs/images/theme-manage-en.webp" alt="クジラメイドテーマ（ダーク）の Manage plugins" width="49%"></p>

[![Open Plugin Market ウェブサイトのトップページ](docs/images/home-en.webp)](https://dshopen.org/ja/)

![Open Plugin Market ウェブサイトのカタログ](docs/images/catalog-en.webp)

## ラベルと並び順

✅ 検証済み · このマーケットによるレビュー済み（[最新のセキュリティレビュー](docs/reviews/plugin-security-review-2026-10-27.md)を参照） · 🔥 急上昇 · ⚡ 更新が活発（30 日間に 10 回以上のリリース） · ◷ 更新からの経過時間を 4 段階で表示 · ↓ ダウンロード数を 7 段階で表示 · ♥ ウェブサイトまたは Open Market タブからのいいね（インストールを含め、1 人・1 プラグイン・1 日につき 1 回。合計 50 未満は減りません。50 以上の場合は 3 日ごとに 1% 減り、小数点以下は切り捨て、減少数は最低 1）。*標準* は、品質で重み付けした約 280 件の週ごとの候補から、トップページの 10 件を 6 時間ごとに入れ替えます。毎週の候補の 40% 以上は前の週に入っていなかったものです。*⊙ スマートおすすめ* も同じ間隔で入れ替わります。ほぼランダムですが、最近の更新と伸びをわずかに優先し、トップページ 10 枠のうち 3 枠を直近 10 日に掲載されたプラグインに充てます。*⚄ ランダム* は毎日それとは別に並べ替えます。インデックスは 6 時間ごとに再構築され、入れ替えは UTC+8 の日付に従います。詳しくは[指標と表示の履歴](docs/market-display.md)（英語）をご覧ください。

## プラグインを掲載する

[掲載リクエストを送ってください](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-add.yml)。公開されたソースコード、インストールできる npm リリース、明記されたライセンスが必要です（メンテナーの承認があれば固定した Git コミットも使えます。[コントリビューションガイド](.github/CONTRIBUTING.md)を参照）。独自のロゴと十分な説明があるプラグインから優先して確認します。

更新はクローズ済みでも元の Issue に返信してください。返信できない場合は[更新フォーム](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-update.yml)を利用してください。PR は不要です。掲載を取り下げるには[削除をリクエスト](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-remove.yml)してください。

掲載後は README にバッジを貼れます。いいね数が表示され、このサイトのプラグインページにリンクします。`dsh-pet` を自分のパッケージ名に置き換えてください。`@scope/name` のようなスコープ付きパッケージは、プラグインの詳細ページから URL エンコード済みの Markdown をコピーしてください。

```md
[![Open Plugin Market](https://img.shields.io/endpoint?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fbadge%2Fdsh-pet.json%3Flang%3Den)](https://dshopen.org/plugins/dsh-pet/)
```

[![Open Plugin Market](https://img.shields.io/endpoint?url=https%3A%2F%2Fdshopen.polang.workers.dev%2Fbadge%2Fdsh-pet.json%3Flang%3Den)](https://dshopen.org/plugins/dsh-pet/)

## スターで応援を ⭐

スターは開発者が受け取れるいちばん手軽なお礼で、このサイトのおすすめにも反映されます。気に入ったプラグインがあれば、そのリポジトリにスターを付けてください。次のスターは、誰かがあなたのリポジトリに付けるものかもしれません。

<a href="https://www.star-history.com/#polang233/dsh-plugin-index&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=polang233/dsh-plugin-index&amp;type=Date&amp;theme=dark">
    <img src="https://api.star-history.com/svg?repos=polang233/dsh-plugin-index&amp;type=Date" alt="polang233/dsh-plugin-index の GitHub スター推移" width="800">
  </picture>
</a>

[メンテナンス](docs/maintenance.md)（英語） · フレンド：[LINUX DO](https://linux.do/t/topic/3421814)

独立したコミュニティプロジェクトであり、DeepSeek とは関係ありません。各プラグインの著作権とライセンスはそれぞれの作者に帰属します。
