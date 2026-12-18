import { startManager } from './service.js';
import { createFinder, categories, description, detailDescription } from '../../skills/dsh-plugin-finder/scripts/market.mjs';

// Magpie calls every exported function as a plugin. Keep a single entry.
export const DshCompanion = async (_, options) => {
  if (typeof Bun !== 'undefined') {
    try { await startManager(Number(options?.managerPort ?? 37481)); }
    catch (error) { console.error('DSH Companion manager unavailable.', error.code ?? 'startup error'); }
  }
  const find = createFinder();
  const language = { type: 'string', enum: ['en', 'zh'] };
  const execute = (args, ctx) => find(args, ctx.abort);
  return {
    tool: {
      search_dsh_plugins: {
        description,
        args: {
          type: 'object', additionalProperties: false,
          properties: {
            query: { type: 'string', maxLength: 160 }, language,
            category: { type: 'string', enum: categories },
            limit: { type: 'integer', minimum: 1, maximum: 10 }
          }
        },
        execute
      },
      get_dsh_plugin: {
        description: detailDescription,
        args: {
          type: 'object', additionalProperties: false, required: ['name'],
          properties: { name: { type: 'string', minLength: 1, maxLength: 214 }, language }
        },
        execute
      }
    }
  };
};
