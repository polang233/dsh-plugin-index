import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { categories, createFinder, description, detailDescription } from '../skills/dsh-plugin-finder/scripts/market.mjs';

serveStdio(() => {
  const server = new McpServer({ name: 'dsh-plugin-finder', version: '0.1.0' }, { capabilities: { tools: {} } });
  const find = createFinder();
  const language = z.enum(['en', 'zh']).optional();
  const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: true };
  async function execute(args, ctx) {
    try {
      const result = await find(args, ctx.signal);
      return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
    } catch (error) {
      const text = error.message === 'Expected an exact package ID.' ? error.message
        : 'Could not load the market. Retry or visit https://dshopen.org/.';
      return { isError: true, content: [{ type: 'text', text }] };
    }
  }
  server.registerTool('search_dsh_plugins', {
    title: 'Search Open Plugin Market', description, annotations,
    inputSchema: z.strictObject({
      query: z.string().max(160).optional(), language, category: z.enum(categories).optional(),
      limit: z.number().int().min(1).max(10).optional()
    })
  }, execute);
  server.registerTool('get_dsh_plugin', {
    title: 'Look up a DSH package', description: detailDescription, annotations,
    inputSchema: z.strictObject({ name: z.string().min(1).max(214), language })
  }, execute);
  return server;
});
