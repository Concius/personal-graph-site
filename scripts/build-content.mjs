#!/usr/bin/env node
/**
 * Pulls the Graph Nodes database from Notion and writes a static snapshot:
 *   public/data/graph.json          nodes, links and cluster colours
 *   public/data/pages/<slug>.json   rendered HTML for each page
 *   public/media/*                  images and files uploaded to Notion
 *
 * Usage:
 *   node scripts/build-content.mjs                 Notion if NOTION_API_KEY is set, else keep the last snapshot, else the sample
 *   node scripts/build-content.mjs --require-notion  fail unless Notion can be read (production builds)
 *   node scripts/build-content.mjs --sample          always use content/sample.js (CI, offline work)
 */
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NotionClient } from '../lib/notion.js';
import { buildGraph } from '../lib/graph-model.js';
import { collectHostedFiles, createContext, renderBlocks } from '../lib/render.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'public', 'data');
const mediaDir = path.join(root, 'public', 'media');
const args = new Set(process.argv.slice(2));

const EXTENSIONS = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp', 'image/svg+xml': '.svg',
  'image/avif': '.avif', 'video/mp4': '.mp4', 'video/webm': '.webm', 'audio/mpeg': '.mp3', 'application/pdf': '.pdf',
};

const exists = (file) => access(file).then(() => true, () => false);

async function loadSource() {
  if (args.has('--sample')) return loadSample('--sample was given');

  const token = process.env.NOTION_API_KEY;
  const databaseId = process.env.NOTION_DATABASE_ID;
  const dataSourceId = process.env.NOTION_DATA_SOURCE_ID;

  if (!token || (!databaseId && !dataSourceId)) {
    const missing = !token ? 'NOTION_API_KEY' : 'NOTION_DATABASE_ID';
    if (args.has('--require-notion')) {
      throw new Error(`${missing} is not set. Production builds need Notion; set it in the Vercel project's environment variables.`);
    }
    if (await exists(path.join(dataDir, 'graph.json'))) {
      console.log(`[content] ${missing} not set; keeping the existing snapshot in public/data.`);
      return null;
    }
    return loadSample(`${missing} not set`);
  }

  const client = new NotionClient(token);
  const sourceId = dataSourceId || await client.getDataSourceId(databaseId);
  const pages = await client.queryAll(sourceId);
  const published = pages.filter((page) => {
    const flag = page.properties?.Published;
    return !flag || flag.type !== 'checkbox' || flag.checkbox;
  });
  const blocksByPageId = new Map();
  for (const page of published) {
    blocksByPageId.set(page.id, await client.getBlockTree(page.id));
  }
  console.log(`[content] Read ${published.length} of ${pages.length} rows from Notion in ${client.requestCount} requests.`);
  return { source: 'notion', pages: published, blocksByPageId };
}

async function loadSample(reason) {
  const { pages, blocks } = await import('../content/sample.js');
  console.log(`[content] Using the sample content (${reason}).`);
  return { source: 'sample', pages, blocksByPageId: new Map(Object.entries(blocks)) };
}

async function downloadFiles(blocksByPageId) {
  const byBlockId = new Map();
  const files = [...blocksByPageId.values()].flatMap((blocks) => collectHostedFiles(blocks));
  if (!files.length) return byBlockId;
  await mkdir(mediaDir, { recursive: true });
  for (const { block, url } of files) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not download a file from block ${block.id}: HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    const type = (response.headers.get('content-type') || '').split(';')[0].trim();
    const fromPath = path.extname(new URL(url).pathname).toLowerCase();
    const ext = EXTENSIONS[type] || (/^\.[a-z0-9]{2,5}$/.test(fromPath) ? fromPath : '.bin');
    const name = createHash('sha256').update(buffer).digest('hex').slice(0, 20) + ext;
    await writeFile(path.join(mediaDir, name), buffer);
    byBlockId.set(block.id, `/media/${name}`);
  }
  console.log(`[content] Downloaded ${files.length} file(s) from Notion.`);
  return byBlockId;
}

async function main() {
  const data = await loadSource();
  if (!data) return;

  const defaults = JSON.parse(await readFile(path.join(root, 'content', 'clusters.json'), 'utf8'));
  const { nodes, links, clusters, warnings } = buildGraph(data.pages, data.blocksByPageId, defaults);
  for (const warning of warnings) console.warn(`[content] ${warning}`);
  if (!nodes.length) throw new Error('No published rows. Tick "Published" on at least one row in Notion.');

  await rm(dataDir, { recursive: true, force: true });
  await rm(mediaDir, { recursive: true, force: true });
  await mkdir(path.join(dataDir, 'pages'), { recursive: true });

  const assets = await downloadFiles(data.blocksByPageId);
  const ctx = createContext({ nodes, assetUrl: (block) => assets.get(block.id) || '' });

  for (const node of nodes) {
    const { html } = renderBlocks(data.blocksByPageId.get(node.pageId) || [], ctx, { idPrefix: `${node.id}--` });
    node.hasContent = html.replace(/<[^>]+>/g, '').trim().length > 0;
    await writeFile(path.join(dataDir, 'pages', `${node.id}.json`), JSON.stringify({ html }));
  }

  // pageId stays out of the public files: the site no longer talks to Notion.
  const publicNodes = nodes.map(({ pageId, ...node }) => node);
  const graph = { generatedAt: new Date().toISOString(), source: data.source, nodes: publicNodes, links, clusters };
  await writeFile(path.join(dataDir, 'graph.json'), JSON.stringify(graph));
  const empty = nodes.filter((n) => !n.hasContent).map((n) => n.name);
  console.log(`[content] Wrote ${nodes.length} pages and ${links.length} links.${empty.length ? ` Pages with no body yet: ${empty.join(', ')}.` : ''}`);
}

main().catch((error) => {
  console.error(`[content] ${error.message}`);
  process.exit(1);
});
