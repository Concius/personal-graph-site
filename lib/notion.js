/**
 * Minimal Notion REST client used at build time only.
 * Handles pagination, nested blocks, rate limits (429) and transient errors.
 */

export const NOTION_VERSION = '2026-03-11';
const API = 'https://api.notion.com/v1';

// Blocks whose children are separate pages or databases, not page content.
const SKIP_CHILDREN = new Set(['child_page', 'child_database']);
const MAX_DEPTH = 8;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class NotionError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'NotionError';
    this.status = status;
    this.code = code;
  }
}

export class NotionClient {
  /**
   * @param {string} token Notion integration secret
   * @param {object} [options]
   * @param {typeof fetch} [options.fetchImpl]
   * @param {number} [options.minIntervalMs] gap between request starts (Notion allows ~3 req/s)
   * @param {number} [options.maxRetries]
   */
  constructor(token, { fetchImpl = globalThis.fetch, minIntervalMs = 340, maxRetries = 5 } = {}) {
    if (!token) throw new Error('NotionClient needs a token');
    this.token = token;
    this.fetchImpl = fetchImpl;
    this.minIntervalMs = minIntervalMs;
    this.maxRetries = maxRetries;
    this.nextSlot = 0;
    this.requestCount = 0;
  }

  async throttle() {
    const now = Date.now();
    const wait = Math.max(0, this.nextSlot - now);
    this.nextSlot = Math.max(now, this.nextSlot) + this.minIntervalMs;
    if (wait) await sleep(wait);
  }

  async request(path, { method = 'GET', body } = {}) {
    for (let attempt = 0; ; attempt++) {
      await this.throttle();
      this.requestCount++;
      let response;
      try {
        response = await this.fetchImpl(`${API}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${this.token}`,
            'Notion-Version': NOTION_VERSION,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (networkError) {
        if (attempt >= this.maxRetries) throw networkError;
        await sleep(500 * 2 ** attempt);
        continue;
      }

      if (response.ok) return response.json();

      const retryable = response.status === 429 || response.status >= 500;
      if (retryable && attempt < this.maxRetries) {
        const retryAfter = Number(response.headers.get('retry-after'));
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** attempt);
        continue;
      }

      let detail = {};
      try { detail = await response.json(); } catch { /* not JSON */ }
      throw new NotionError(
        `Notion ${method} ${path} failed with ${response.status}: ${detail.message || response.statusText}`,
        response.status,
        detail.code,
      );
    }
  }

  /** Resolves a database ID to its (first) data source ID. */
  async getDataSourceId(databaseId) {
    const database = await this.request(`/databases/${encodeURIComponent(databaseId)}`);
    const sources = database.data_sources || [];
    if (!sources.length) throw new Error(`Database ${databaseId} has no data sources`);
    if (sources.length > 1) {
      console.warn(`Database has ${sources.length} data sources; using "${sources[0].name}". Set NOTION_DATA_SOURCE_ID to pick another.`);
    }
    return sources[0].id;
  }

  /** Every row of a data source, following pagination. */
  async queryAll(dataSourceId) {
    const rows = [];
    let cursor;
    do {
      const page = await this.request(`/data_sources/${encodeURIComponent(dataSourceId)}/query`, {
        method: 'POST',
        body: { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) },
      });
      rows.push(...page.results);
      cursor = page.has_more ? page.next_cursor : undefined;
    } while (cursor);
    return rows.filter((row) => row.object === 'page' && !row.in_trash && !row.archived);
  }

  /** Direct children of a block, following pagination. */
  async listChildren(blockId) {
    const blocks = [];
    let cursor;
    do {
      const query = new URLSearchParams({ page_size: '100' });
      if (cursor) query.set('start_cursor', cursor);
      const page = await this.request(`/blocks/${encodeURIComponent(blockId)}/children?${query}`);
      blocks.push(...page.results);
      cursor = page.has_more ? page.next_cursor : undefined;
    } while (cursor);
    return blocks.filter((block) => !block.in_trash && !block.archived);
  }

  /** Children of a block with their own children attached as `block.children`, recursively. */
  async getBlockTree(blockId, depth = 0) {
    const blocks = await this.listChildren(blockId);
    if (depth >= MAX_DEPTH) return blocks;
    for (const block of blocks) {
      if (block.type === 'synced_block' && block.synced_block?.synced_from?.block_id) {
        block.children = await this.getBlockTree(block.synced_block.synced_from.block_id, depth + 1);
      } else if (block.has_children && !SKIP_CHILDREN.has(block.type)) {
        block.children = await this.getBlockTree(block.id, depth + 1);
      }
    }
    return blocks;
  }
}
