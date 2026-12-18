# DSH Plugin Finder MCP

Search [Open Plugin Market](https://dshopen.org/) for DeepSeek Harness plugins in English or Chinese. Use Node.js 24+ with a stdio MCP client.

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

Ask for DSH plugins that export Zotero annotations. The read-only tools are
`search_dsh_plugins` (query, language, category, limit) and `get_dsh_plugin`
(exact name, optional language). Search runs locally over public files from
dshopen.org. The server never installs plugins or reads your DSH profile.
A review applies to the listed version and scope. Check compatibility before installing.

[Source and setup](https://github.com/polang233/dsh-plugin-index/blob/main/docs/companion.md)
