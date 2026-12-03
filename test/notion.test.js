import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOTION_VERSION, NotionClient } from '../lib/notion.js';

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

function fakeFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const path = url.replace('https://api.notion.com/v1', '');
    for (const [pattern, handler] of routes) {
      if (pattern.test(path)) return handler(path, init, calls);
    }
    return json({ message: `no route for ${path}` }, 404);
  };
  return { fetchImpl, calls };
}

test('queries follow pagination and send the API version', async () => {
  const { fetchImpl, calls } = fakeFetch([
    [/^\/data_sources\/ds\/query$/, (_p, init) => {
      const body = JSON.parse(init.body);
      return body.start_cursor
        ? json({ results: [{ object: 'page', id: 'p2' }], has_more: false })
        : json({ results: [{ object: 'page', id: 'p1' }, { object: 'page', id: 'gone', in_trash: true }], has_more: true, next_cursor: 'c2' });
    }],
  ]);
  const client = new NotionClient('secret', { fetchImpl, minIntervalMs: 0 });
  const rows = await client.queryAll('ds');
  assert.deepEqual(rows.map((r) => r.id), ['p1', 'p2']);
  assert.equal(calls[0].init.headers['Notion-Version'], NOTION_VERSION);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer secret');
});

test('block trees are fetched recursively, skipping child pages', async () => {
  const { fetchImpl, calls } = fakeFetch([
    [/^\/blocks\/page\/children/, () => json({ results: [
      { id: 'list', type: 'bulleted_list_item', has_children: true, bulleted_list_item: {} },
      { id: 'sub', type: 'child_page', has_children: true, child_page: {} },
    ], has_more: false })],
    [/^\/blocks\/list\/children/, () => json({ results: [{ id: 'leaf', type: 'paragraph', has_children: false, paragraph: {} }], has_more: false })],
  ]);
  const client = new NotionClient('secret', { fetchImpl, minIntervalMs: 0 });
  const tree = await client.getBlockTree('page');
  assert.equal(tree[0].children[0].id, 'leaf');
  assert.equal(tree[1].children, undefined);
  assert.equal(calls.length, 2);
});

test('429 responses are retried after Retry-After', async () => {
  let attempts = 0;
  const { fetchImpl } = fakeFetch([
    [/^\/databases\/db$/, () => (++attempts < 2 ? json({ message: 'slow down' }, 429, { 'retry-after': '0.01' }) : json({ data_sources: [{ id: 'ds1', name: 'Graph Nodes' }] }))],
  ]);
  const client = new NotionClient('secret', { fetchImpl, minIntervalMs: 0 });
  assert.equal(await client.getDataSourceId('db'), 'ds1');
  assert.equal(attempts, 2);
});

test('other errors fail with Notion\'s message', async () => {
  const { fetchImpl } = fakeFetch([[/^\/databases\/db$/, () => json({ message: 'Could not find database', code: 'object_not_found' }, 404)]]);
  const client = new NotionClient('secret', { fetchImpl, minIntervalMs: 0 });
  await assert.rejects(client.getDataSourceId('db'), /404: Could not find database/);
});
