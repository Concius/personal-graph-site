import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGraph, readRow } from '../lib/graph-model.js';
import { normalizeSlug, notionPageIdFromHref } from '../lib/ids.js';
import { pages, blocks } from '../content/sample.js';

const sample = () => buildGraph(pages, new Map(Object.entries(blocks)), {
  projects: { color: '#f87171', bgLight: '#fee2e2', bgDark: '#450a0a' },
});

test('unpublished rows are left out', () => {
  const { nodes } = sample();
  assert.ok(!nodes.some((n) => n.id === 'todo'));
  assert.equal(nodes.length, 9);
});

test('group labels keep their Notion spelling', () => {
  const { clusters } = sample();
  assert.equal(clusters.llm.name, 'LLM');
  assert.equal(clusters.meta.name, 'Meta');
});

test('cluster colours come from the rows, then from the defaults file', () => {
  const { clusters } = sample();
  assert.equal(clusters.meta.color, '#64748b'); // About Me's colour, not the empty Todo row
  assert.equal(clusters.projects.color, '#f87171'); // no row colour, so the default
});

test('links come from [[wiki links]] and are undirected and unique', () => {
  const { links } = sample();
  assert.deepEqual(links.map((l) => `${l.source}->${l.target}`).sort(), ['home->about', 'home->combatheroes', 'home->papers', 'home->unespedia']);
});

test('slugs are normalised and duplicates are skipped with a warning', () => {
  const row = (id, slug) => ({ id, properties: { Name: { type: 'title', title: [{ plain_text: slug }] }, Slug: { type: 'rich_text', rich_text: [{ plain_text: slug }] } } });
  const { nodes, warnings } = buildGraph([row('a', 'My Page'), row('b', 'my-page')], new Map());
  assert.deepEqual(nodes.map((n) => n.id), ['my-page']);
  assert.equal(warnings.length, 1);
});

test('rows without a Weight get a default, and bad colours are ignored', () => {
  const row = readRow({ id: 'x', properties: { Name: { type: 'title', title: [{ plain_text: 'X' }] }, Color: { type: 'rich_text', rich_text: [{ plain_text: 'red;background:url(x)' }] } } });
  assert.equal(row.weight, 3);
  assert.equal(row.color, '');
});

test('normalizeSlug and Notion link parsing', () => {
  assert.equal(normalizeSlug('  Café Notes '), 'cafe-notes');
  assert.equal(notionPageIdFromHref('/2f87dd6b6f4980b1bdf3f0909d9b2246'), '2f87dd6b6f4980b1bdf3f0909d9b2246');
  assert.equal(notionPageIdFromHref('https://www.notion.so/Papers-2f87dd6b6f4980b1bdf3f0909d9b2246?pvs=4'), '2f87dd6b6f4980b1bdf3f0909d9b2246');
  assert.equal(notionPageIdFromHref('https://app.notion.com/p/2f87dd6b-6f49-80b1-bdf3-f0909d9b2246'), '2f87dd6b6f4980b1bdf3f0909d9b2246');
  assert.equal(notionPageIdFromHref('https://github.com/Concius/2f87dd6b6f4980b1bdf3f0909d9b2246'), null);
});
