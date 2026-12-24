# DSH Companion and Plugin Finder

Use one search interface per agent. The Magpie plugin and the standalone
MCP server both provide `search_dsh_plugins` and `get_dsh_plugin`. The skill works without either.

## Magpie

Install this repository directly from GitHub, or pass the absolute path
to your local checkout to try changes before publishing.

```sh
magpie plugin add github:polang233/dsh-plugin-index
magpie plugin list
```

The repository root has a native page and uses semver to match DSH version requirements.
Select its tools for your agent in Magpie’s Library. Tool names may carry
a package prefix. Only install one copy of the plugin.

Magpie Desktop opens with nine picks. Load more to see up to 30 each day.
The first nine use the same daily shuffle,
likes and recommendation scores as the DSH market, excluding installed
plugins and other markets. The companion retrieves public listings, icons,
likes, first listing dates and display metadata from dshopen.org. Cards show
GitHub stars, 30-day npm downloads and market likes when available.
The companion sends no usage telemetry. Search terms, setup lists and
desktop settings stay local. Public file requests still reach the market
and count toward aggregate traffic statistics.
Search and category filters switch to the full catalog. Four starter kits
remain available offline. The kit builder only displays commands. Review
them before running them. Save the setup locally or export its package names.

## Local management

Open **Installed** or **Recovery** in Magpie Desktop. The local service listens
on IPv4 loopback at port 37481. Change the plugin option `managerPort` if
needed. The Magpie page connects automatically using a private launch route for the embedded frame. Magpie can reuse this route
during host restarts for 30 minutes. The API key changes at every restart. The API key stays out of the URL. Do not share the frame URL or copy
an active installation's `page/.local/` folder into a distribution. Magpie
must be able to write this private folder. The public web catalog and MCP
tools cannot manage DSH. A bare loopback URL does not grant access.

The manager reads the desktop profile under `DSH_HOME` or `~/.dsh`.
Quit DSH Desktop before confirming any change. It reads bundle names
and installed manifests, leaves system bundles alone, and takes a private
snapshot of `package.json` and `pnpm-lock.yaml` under the profile's
`.dsh-companion` directory before edits. Keep these snapshots private.
The page lists the latest 20. Backups remain on disk.

- **Check updates** reads the public market index. Only newer indexed
  npm releases of ordinary registry dependencies are offered. Custom and
  Git sources remain on their original source. DSH runs package operations
  with install scripts disabled and its compatibility checks intact.
- **Disable all third-party plugins** removes third-party bundle selections.
  Installed packages and user data stay in place. Try starting DSH and
  re-enable plugins one at a time to isolate a broken bundle.
- **Restore** replaces the desktop manifest and lockfile with the chosen
  snapshot. A dependency change also requires the DSH CLI and a frozen
  reinstall, which may need network access. If the command fails, keep DSH
  closed and check the profile and CLI diagnostics before retrying.
  Conversations, custom patches and plugin data are outside these snapshots.

The CLI is resolved from the macOS application bundle or a native
`dsh` executable on PATH. If it cannot be found, disable and recovery
operations that only change bundle selection are still available.

### Development

With Node.js 24+ and pnpm 11, install the repository dependencies using
`pnpm install --frozen-lockfile --ignore-scripts`. Run `pnpm build:companion`
to get a self-contained folder in `.local/magpie-dsh-companion` and open
`.local/companion-preview.html` to preview the page without Magpie. Its
local catalog shows source listings, including any excluded by the last
build. The published view uses only the validated index.

The [starter kits](../scripts/companion-page.mjs) are generated from
`data/sources.json`. Run `node scripts/prepare-companion.mjs --refresh` to
refresh the tracked offline picks after changing a kit. Keep the entry,
page files, artwork and picks in Git for direct installs. Use the
`magpie-plugin` repository topic for GitHub discovery once those files
are published. See [Magpie plugin discovery](https://usemagpie.ai/docs/plugins).

## Standalone skill

Copy [dsh-plugin-finder](../skills/dsh-plugin-finder/) as a folder into a
client's skills directory, including the scripts. For example, Codex uses
`~/.codex/skills/` and Claude Code uses `~/.claude/skills/`. The scripts
require Node.js 20+ and have no third-party dependencies.

```sh
node skills/dsh-plugin-finder/scripts/find.mjs "PDF notes" en 3
node skills/dsh-plugin-finder/scripts/find.mjs --picks zh
node skills/dsh-plugin-finder/scripts/find.mjs --name=dsh-zotero zh
```

## Standalone MCP server

With Node.js 24 or later, configure your stdio client to launch the
[npm package](https://www.npmjs.com/package/dsh-plugin-finder-mcp).
The [official MCP Registry entry](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.polang233%2Fdsh-plugin-finder/versions/latest)
lists both the local package and the hosted endpoint.

```json
{
  "mcpServers": {
    "dsh-plugin-finder": {
      "command": "npx",
      "args": ["-y", "dsh-plugin-finder-mcp"]
    }
  }
}
```

### Build from source

With the repository dependencies installed, run `pnpm build:finder`. The
resulting file is portable. Use its absolute path in your client's stdio
configuration. Start Node directly so package-manager output stays off stdout.

```json
{
  "mcpServers": {
    "dsh-plugin-finder": {
      "command": "node",
      "args": ["/absolute/path/to/.local/dsh-plugin-finder-mcp.mjs"]
    }
  }
}
```

During development, use the absolute path to `scripts/finder-mcp.mjs` instead.
The server accepts a query of up to 160 characters, a language (`en` or
`zh`) and a limit from 1 to 10. The defaults return five current picks in
English. Use `category` to narrow the results. A `partial` match means no
listing contained every term. Chinese queries can match character pairs
across fields. Use `get_dsh_plugin` with an exact `name` and optional
`language` to avoid fuzzy results entirely.

## What leaves the machine

For local searches, the finder downloads `https://dshopen.org/index.json` and
`https://dshopen.org/display.json` on demand and caches them in memory
for five minutes. Keywords stay in the client and its agent session.
The market receives ordinary file requests. No profile, credentials or
conversation content is required.

An absent DSH range means the author did not declare one. The review field
uses the listed version's local evidence. It stays empty for third-party
endorsements, version mismatches and missing display data. Package checks
and static security reviews have different [scopes](reviews/review-policy.md).
An npm command targets the desktop profile and the exact version. For a Git
source use the market index in DSH Discover to retain the pinned source.

## Remote MCP

Use `https://mcp.dshopen.org/mcp` with a Streamable HTTP client. Only the
local skill and stdio server keep queries on your computer. The hosted
service receives the keywords or package ID and searches the public
catalog. Do not send credentials or private content. Neither interface
can change your desktop profile.

## Publishing

Run `pnpm build:finder` from the repository root to prepare both the local
file and the npm package under `packages/dsh-plugin-finder-mcp/`. Check
the tarball before publishing. Use the npm package version in `server.json`
and `scripts/finder-server.mjs`. Register with `mcp-publisher publish`
after the npm package is public.

Deploy the HTTP worker separately with
`npx wrangler deploy --config cloudflare/finder.wrangler.jsonc --keep-vars`.
It uses the existing dshopen service binding and stores only resolved public
catalog data in memory. Check tools/list and tools/call after deployment.
