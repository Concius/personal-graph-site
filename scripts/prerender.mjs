#!/usr/bin/env node
/**
 * Runs after `vite build`. Writes one HTML file per page so every page has its own
 * URL, title, description and readable text for search engines and link previews:
 *   dist/index.html          home page
 *   dist/<slug>/index.html   every other page
 *   dist/404.html, dist/sitemap.xml, dist/robots.txt
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import site from '../site.config.js';
import { escapeHtml } from '../lib/render.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const base = site.url.replace(/\/$/, '');
const home = site.openOnStart || 'home';

const template = await readFile(path.join(dist, 'index.html'), 'utf8');
const graph = JSON.parse(await readFile(path.join(dist, 'data', 'graph.json'), 'utf8'));
const pathFor = (slug) => (slug === home ? '/' : `/${encodeURIComponent(slug)}`);

function nodeIndexHtml() {
  const groups = new Map();
  for (const node of graph.nodes) {
    if (!groups.has(node.group)) groups.set(node.group, []);
    groups.get(node.group).push(node);
  }
  return [...groups].map(([key, members]) => {
    const items = members.map((node) => `<li><a href="${pathFor(node.id)}" data-node="${escapeHtml(node.id)}">${escapeHtml(node.name)}</a>${node.description ? `<span class="desc">${escapeHtml(node.description)}</span>` : ''}</li>`).join('');
    return `<h2>${escapeHtml(graph.clusters[key]?.name || key)}</h2><ul>${items}</ul>`;
  }).join('');
}
const index = nodeIndexHtml();

function setHead(html, { title, description, url, noindex = false }) {
  const t = escapeHtml(title);
  const d = escapeHtml(description);
  const u = escapeHtml(url);
  let out = html
    .replace(/<title>[^<]*<\/title>/, `<title>${t}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${d}$2`)
    .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${u}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${t}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${d}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${u}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${t}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${d}$2`);
  if (noindex) out = out.replace('<meta name="author"', '<meta name="robots" content="noindex">\n  <meta name="author"');
  return out;
}

function page({ title, description, url, body, noindex }) {
  return setHead(template, { title, description, url, noindex })
    .replace('<!--STATIC_CONTENT-->', body)
    .replace('<!--NODE_INDEX-->', index);
}

async function pageBody(node) {
  const { html } = JSON.parse(await readFile(path.join(dist, 'data', 'pages', `${node.id}.json`), 'utf8'));
  const content = html.trim() ? html : `<p>${escapeHtml(node.description || 'Nothing here yet.')}</p>`;
  return `<h1>${escapeHtml(node.name)}</h1>${content}`;
}

const urls = [];
for (const node of graph.nodes) {
  const isHome = node.id === home;
  const url = `${base}${pathFor(node.id)}`;
  const body = isHome ? `<p><strong>${escapeHtml(site.name)}</strong></p>${await pageBody(node)}` : await pageBody(node);
  const html = page({
    title: isHome ? site.title : `${node.name} — ${site.name}`,
    description: isHome ? site.description : (node.description || site.description),
    url,
    body,
  });
  const file = isHome ? path.join(dist, 'index.html') : path.join(dist, node.id, 'index.html');
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, html);
  urls.push({ loc: url, lastmod: node.updated?.slice(0, 10) });
}
if (!graph.nodes.some((n) => n.id === home)) {
  await writeFile(path.join(dist, 'index.html'), page({ title: site.title, description: site.description, url: `${base}/`, body: `<h1>${escapeHtml(site.name)}</h1>` }));
  urls.unshift({ loc: `${base}/` });
}

await writeFile(path.join(dist, '404.html'), page({
  title: `Page not found — ${site.name}`,
  description: site.description,
  url: `${base}/`,
  noindex: true,
  body: '<h1>Page not found</h1><p>There is no page at this address. Every page on the site is listed under Pages.</p>',
}));

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${escapeHtml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;
await writeFile(path.join(dist, 'sitemap.xml'), sitemap);
await writeFile(path.join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`);

console.log(`[prerender] Wrote ${graph.nodes.length} pages, 404.html, sitemap.xml and robots.txt (${graph.source} content).`);
