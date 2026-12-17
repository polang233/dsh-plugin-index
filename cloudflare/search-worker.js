import { DurableObject } from 'cloudflare:workers';
import { handleSearch, reserveQuery, syncDocuments } from './search.js';

// A single named object serializes the daily allowance across all regions.
export class SearchBudget extends DurableObject {
  reserve() {
    return reserveQuery(this.ctx.storage.sql, new Date().toISOString().slice(0, 10));
  }
}

export default {
  fetch(request, env) {
    return handleSearch(request, env.SEARCH, () => env.LIMIT.getByName('pilot').reserve());
  },
  async scheduled(controller, env) {
    await syncDocuments(env.SITE, env.SEARCH.items);
  }
};
