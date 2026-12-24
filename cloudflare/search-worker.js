import { DurableObject } from 'cloudflare:workers';
import { handleSearch, reserveQuery } from './search.js';
import { MONTHLY_LIMIT, initSync, publishedCatalog, loadCatalog, inventory, reconcile, drain, monthlyUploads } from './search-sync.js';

const INTERVAL = 6 * 60 * 60 * 1000;

// Keep the original singleton name and budget table across the pilot upgrade.
const budget = env => env.LIMIT.getByName('pilot');

export class SearchBudget extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    initSync(ctx.storage.sql);
    // Bootstrap once on upgrade. The clock takes over once a run has been recorded.
    ctx.blockConcurrencyWhile(async () => {
      const state = await ctx.storage.get('sync');
      // Earlier deployments recorded completion at upload time, without an indexed count.
      if (!state || (state.phase === 'complete' && state.indexed == null)) await this.start(Date.now());
    });
  }

  reserve() {
    return reserveQuery(this.ctx.storage.sql, new Date().toISOString().slice(0, 10));
  }

  // Map ranked keys back to published Markdown. Never return an unrelated or withdrawn item.
  documents(keys) {
    const sql = this.ctx.storage.sql;
    return [...new Set(keys)].flatMap(key => sql.exec('SELECT body FROM catalog WHERE key=?', key).toArray().map(r => r.body));
  }

  async status() {
    const { sql } = this.ctx.storage;
    const month = new Date().toISOString().slice(0, 7);
    const state = await this.ctx.storage.get('sync');
    const used = sql.exec('SELECT used FROM ingestion WHERE month=?', month).toArray()[0]?.used ?? 0;
    const today = new Date().toISOString().slice(0, 10);
    const queries = sql.exec('SELECT used FROM budget WHERE day=?', today).toArray()[0]?.used ?? 0;
    const uploads = monthlyUploads(sql, month);
    return { phase: state?.phase ?? 'waiting', packages: state?.packages, indexed: state?.indexed, remaining: state?.remaining, retries: state?.failures ?? 0,
      today, queries, month, reservedUnits: used, monthlyLimit: MONTHLY_LIMIT,
      versionOnly: state?.versionOnly, uploads,
      unclassifiedUnits: used - uploads.reduce((sum, row) => sum + row.units, 0),
      lastStarted: state?.started, lastCompleted: state?.completed };
  }

  async wake(scheduledTime) {
    const state = await this.ctx.storage.get('sync');
    if (state && scheduledTime - state.started < INTERVAL) return;
    await this.start(scheduledTime, state?.completed);
  }

  async start(started, completed) {
    const storage = this.ctx.storage;
    await storage.put('sync', { phase: 'source', started, completed });
    await storage.setAlarm(Date.now());
  }

  async alarm() {
    const storage = this.ctx.storage;
    const state = await storage.get('sync');
    const items = this.env.SEARCH.items;
    try {
      if (state.phase === 'source') {
        const index = await publishedCatalog(this.env.SITE);
        state.versionOnly = loadCatalog(storage, index);
        state.packages = index.plugins.length;
        state.page = 1;
        state.phase = 'inventory';
      } else if (state.phase === 'inventory') {
        state.page = await inventory(storage.sql, items, state.page);
        if (!state.page) {
          state.phase = reconcile(storage, state);
          if (state.phase === 'complete') state.completed = Date.now();
        }
      } else if (state.phase === 'upload') {
        const result = await drain(storage.sql, items);
        state.phase = result === 'complete' ? 'settling' : result;
      } else if (state.phase === 'settling') {
        storage.sql.exec('DELETE FROM inventory');
        state.page = 1;
        state.checks = (state.checks ?? 0) + 1;
        state.phase = 'inventory';
      } else return;
      state.failures = 0;
    } catch (error) {
      console.error('Search sync failed', state.phase, error.message);
      state.failures = (state.failures ?? 0) + 1;
      if (state.failures >= 5) state.phase = 'failed';
    }
    if (state.phase !== 'inventory' && state.phase !== 'source') {
      state.remaining = storage.sql.exec('SELECT count(*) AS n FROM work').one().n;
    }
    await storage.put('sync', state);
    if (state.phase === 'settling') {
      await storage.setAlarm(Date.now() + 4 * 60 * 1000);
    } else if (['source', 'inventory', 'upload'].includes(state.phase)) {
      await storage.setAlarm(Date.now() + (state.failures ? 10000 * 2 ** state.failures : 4000));
    }
  }
}

export default {
  async fetch(request, env) {
    const counter = budget(env);
    if (request.method === 'GET' && new URL(request.url).pathname === '/status.json') {
      return Response.json(await counter.status(), { headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
    }
    return handleSearch(request, env.SEARCH, counter);
  },
  async scheduled(controller, env) {
    await budget(env).wake(controller.scheduledTime);
  }
};
