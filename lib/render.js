/**
 * Turns Notion blocks (with `children` attached) into safe HTML, and extracts
 * graph links from them. Everything from Notion is escaped; only http(s),
 * mailto and same-site links survive.
 */
import { normalizeId, normalizeSlug, notionPageIdFromHref } from './ids.js';

const WIKI_LINK = /\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\]/g;

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Returns the URL if it is http(s) or mailto, otherwise null. */
export function safeUrl(url) {
  if (!url) return null;
  const value = String(url).trim();
  try {
    const parsed = new URL(value);
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

const COLORS = new Set(['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red']);

export function plainText(richText) {
  return (richText || []).map((rt) => rt.plain_text || '').join('');
}

/**
 * Rendering context.
 * @typedef {object} RenderContext
 * @property {Map<string,string>} slugByPageId normalized page ID -> node slug
 * @property {Map<string,{name:string}>} nodesBySlug
 * @property {(slug:string)=>string} [hrefForSlug]
 * @property {(block:object, url:string)=>string} [assetUrl] rewrites Notion-hosted file URLs
 */

export function createContext({ nodes, assetUrl, hrefForSlug }) {
  const slugByPageId = new Map();
  const nodesBySlug = new Map();
  for (const node of nodes) {
    nodesBySlug.set(node.id, node);
    if (node.pageId) slugByPageId.set(normalizeId(node.pageId), node.id);
  }
  return {
    slugByPageId,
    nodesBySlug,
    assetUrl: assetUrl || ((block, url) => url),
    hrefForSlug: hrefForSlug || ((slug) => (slug === 'home' ? '/' : `/${encodeURIComponent(slug)}`)),
  };
}

function nodeLink(ctx, slug, label) {
  const node = ctx.nodesBySlug.get(slug);
  if (!node) return escapeHtml(label ?? slug);
  const text = label ?? node.name;
  return `<a href="${escapeHtml(ctx.hrefForSlug(slug))}" class="node-link" data-node="${escapeHtml(slug)}">${escapeHtml(text)}</a>`;
}

/** Splits text on [[slug]] / [[slug|label]] and renders each part. */
function renderTextWithWikiLinks(text, ctx) {
  let html = '';
  let last = 0;
  for (const match of text.matchAll(WIKI_LINK)) {
    html += escapeHtml(text.slice(last, match.index));
    const slug = normalizeSlug(match[1]);
    const label = match[2]?.trim();
    html += ctx.nodesBySlug.has(slug) ? nodeLink(ctx, slug, label) : escapeHtml(label || match[1].trim());
    last = match.index + match[0].length;
  }
  return html + escapeHtml(text.slice(last));
}

function wrapAnnotations(html, annotations = {}) {
  let out = html;
  if (annotations.code) out = `<code>${out}</code>`;
  if (annotations.bold) out = `<strong>${out}</strong>`;
  if (annotations.italic) out = `<em>${out}</em>`;
  if (annotations.strikethrough) out = `<s>${out}</s>`;
  if (annotations.underline) out = `<u>${out}</u>`;
  const color = annotations.color;
  if (color && color !== 'default') {
    const [base, background] = color.split('_');
    if (COLORS.has(base)) out = `<span class="${background ? 'bg' : 'fg'}-${base}">${out}</span>`;
  }
  return out;
}

function renderRichTextItem(rt, ctx) {
  // Mentions of graph pages become graph links; other mentions render as text.
  if (rt.type === 'mention') {
    const mention = rt.mention || {};
    const pageId = mention.page?.id || mention.link_to_page?.page_id;
    if (pageId) {
      const slug = ctx.slugByPageId.get(normalizeId(pageId));
      return slug ? nodeLink(ctx, slug) : escapeHtml(rt.plain_text);
    }
    if (mention.type === 'link_preview' || mention.type === 'link_mention') {
      const url = safeUrl(mention.link_preview?.url || mention.link_mention?.href || rt.href);
      const text = escapeHtml(rt.plain_text || url);
      return url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text;
    }
    return wrapAnnotations(escapeHtml(rt.plain_text), rt.annotations);
  }

  if (rt.type === 'equation') {
    return `<code class="math">${escapeHtml(rt.equation?.expression ?? rt.plain_text)}</code>`;
  }

  const text = rt.plain_text || '';
  const href = rt.href || rt.text?.link?.url;
  if (href) {
    const targetPage = notionPageIdFromHref(href);
    if (targetPage) {
      const slug = ctx.slugByPageId.get(targetPage);
      const inner = wrapAnnotations(escapeHtml(text), rt.annotations);
      return slug
        ? `<a href="${escapeHtml(ctx.hrefForSlug(slug))}" class="node-link" data-node="${escapeHtml(slug)}">${inner}</a>`
        : inner; // a private Notion page: keep the words, drop the link
    }
    const url = safeUrl(href);
    const inner = wrapAnnotations(escapeHtml(text), rt.annotations);
    return url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : inner;
  }
  return wrapAnnotations(renderTextWithWikiLinks(text, ctx), rt.annotations);
}

export function renderRichText(richText, ctx) {
  return (richText || []).map((rt) => renderRichTextItem(rt, ctx)).join('');
}

function headingId(text, used) {
  const base = text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'section';
  let id = base;
  for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
  used.add(id);
  return id;
}

const LIST_TYPES = { bulleted_list_item: 'ul', numbered_list_item: 'ol', to_do: 'ul' };

function fileUrl(file) {
  return file?.file?.url || file?.external?.url || '';
}

function iconHtml(icon) {
  if (!icon) return '💡';
  if (icon.type === 'emoji') return escapeHtml(icon.emoji);
  return '💡';
}

function youtubeEmbed(url) {
  try {
    const parsed = new URL(url);
    let id = null;
    if (/(^|\.)youtube\.com$/.test(parsed.hostname)) id = parsed.searchParams.get('v') || parsed.pathname.match(/\/(?:embed|shorts)\/([\w-]{6,})/)?.[1];
    if (parsed.hostname === 'youtu.be') id = parsed.pathname.slice(1);
    if (id && /^[\w-]{6,}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
  } catch { /* not a URL */ }
  return null;
}

function hostLabel(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

/**
 * Renders a list of blocks to HTML.
 * @returns {{html: string, headings: {id:string, text:string, level:number}[]}}
 */
export function renderBlocks(blocks, ctx, { idPrefix = '' } = {}) {
  const state = { usedIds: new Set(), headings: [], hasToc: false, idPrefix };
  const html = renderBlockList(blocks || [], ctx, state);
  const toc = state.headings.length
    ? `<ul>${state.headings.map((h) => `<li class="toc-l${h.level}"><a href="#${h.id}">${escapeHtml(h.text)}</a></li>`).join('')}</ul>`
    : '';
  return { html: html.replace('<!--TOC-->', toc), headings: state.headings };
}

function renderBlockList(blocks, ctx, state) {
  let html = '';
  for (let i = 0; i < blocks.length; i++) {
    const listTag = LIST_TYPES[blocks[i].type];
    if (listTag) {
      // Group consecutive items of the same list type.
      const type = blocks[i].type;
      const items = [];
      while (i < blocks.length && blocks[i].type === type) items.push(blocks[i++]);
      i--;
      const cls = type === 'to_do' ? ' class="todo-list"' : '';
      html += `<${listTag}${cls}>${items.map((item) => renderBlock(item, ctx, state)).join('')}</${listTag}>`;
    } else {
      html += renderBlock(blocks[i], ctx, state);
    }
  }
  return html;
}

function renderChildren(block, ctx, state) {
  return block.children?.length ? renderBlockList(block.children, ctx, state) : '';
}

function renderBlock(block, ctx, state) {
  const type = block.type;
  const content = block[type] || {};
  const text = () => renderRichText(content.rich_text, ctx);
  const children = () => renderChildren(block, ctx, state);

  switch (type) {
    case 'paragraph': {
      const inner = text();
      return (inner ? `<p>${inner}</p>` : '') + children();
    }
    case 'heading_1':
    case 'heading_2':
    case 'heading_3': {
      // Page titles are <h1>, so Notion's heading levels shift down by one.
      const level = Number(type.slice(-1)) + 1;
      const label = plainText(content.rich_text);
      const id = state.idPrefix + headingId(label, state.usedIds);
      state.headings.push({ id, text: label, level: level - 1 });
      const heading = `<h${level} id="${id}">${text()}</h${level}>`;
      if (content.is_toggleable) return `<details><summary>${heading}</summary>${children()}</details>`;
      return heading + children();
    }
    case 'bulleted_list_item':
    case 'numbered_list_item':
      return `<li>${text()}${children()}</li>`;
    case 'to_do': {
      const checked = Boolean(content.checked);
      return `<li class="todo-item${checked ? ' checked' : ''}"><span class="todo-checkbox" aria-hidden="true">${checked ? '☑' : '☐'}</span><span class="visually-hidden">${checked ? 'Done: ' : 'To do: '}</span><span>${text()}${children()}</span></li>`;
    }
    case 'toggle':
      return `<details><summary>${text()}</summary>${children()}</details>`;
    case 'quote':
      return `<blockquote>${text()}${children()}</blockquote>`;
    case 'callout':
      return `<aside class="callout"><span class="callout-icon" aria-hidden="true">${iconHtml(content.icon)}</span><div class="callout-content">${text()}${children()}</div></aside>`;
    case 'code': {
      const language = String(content.language || 'plain text').replace(/[^a-z0-9+#-]/gi, '-');
      const caption = content.caption?.length ? `<figcaption>${renderRichText(content.caption, ctx)}</figcaption>` : '';
      return `<figure class="code"><pre><code class="language-${escapeHtml(language)}">${escapeHtml(plainText(content.rich_text))}</code></pre>${caption}</figure>`;
    }
    case 'equation':
      return `<pre class="math"><code>${escapeHtml(content.expression)}</code></pre>`;
    case 'divider':
      return '<hr>';
    case 'image': {
      const raw = fileUrl(content);
      const src = content.type === 'file' ? ctx.assetUrl(block, raw) : safeUrl(raw);
      if (!src) return '';
      const alt = plainText(content.caption);
      const caption = content.caption?.length ? `<figcaption>${renderRichText(content.caption, ctx)}</figcaption>` : '';
      return `<figure><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async">${caption}</figure>`;
    }
    case 'video': {
      const raw = fileUrl(content);
      const caption = content.caption?.length ? `<figcaption>${renderRichText(content.caption, ctx)}</figcaption>` : '';
      if (content.type === 'file') {
        const src = ctx.assetUrl(block, raw);
        return src ? `<figure><video src="${escapeHtml(src)}" controls preload="metadata"></video>${caption}</figure>` : '';
      }
      const embed = youtubeEmbed(raw);
      if (embed) {
        const title = escapeHtml(plainText(content.caption) || 'Video');
        return `<figure class="video"><iframe src="${escapeHtml(embed)}" title="${title}" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe>${caption}</figure>`;
      }
      const url = safeUrl(raw);
      return url ? `<p><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Watch the video on ${escapeHtml(hostLabel(url))}</a></p>` : '';
    }
    case 'audio': {
      const raw = fileUrl(content);
      const src = content.type === 'file' ? ctx.assetUrl(block, raw) : safeUrl(raw);
      return src ? `<audio src="${escapeHtml(src)}" controls preload="none"></audio>` : '';
    }
    case 'file':
    case 'pdf': {
      const raw = fileUrl(content);
      const src = content.type === 'file' ? ctx.assetUrl(block, raw) : safeUrl(raw);
      if (!src) return '';
      const label = content.caption?.length ? renderRichText(content.caption, ctx) : escapeHtml(content.name || (type === 'pdf' ? 'PDF' : 'Download file'));
      return `<p class="file"><a href="${escapeHtml(src)}" target="_blank" rel="noopener noreferrer">📄 ${label}</a></p>`;
    }
    case 'bookmark':
    case 'embed':
    case 'link_preview': {
      const url = safeUrl(content.url);
      if (!url) return '';
      const label = content.caption?.length ? renderRichText(content.caption, ctx) : escapeHtml(url);
      return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="bookmark"><span class="bookmark-title">${label}</span><span class="bookmark-host">${escapeHtml(hostLabel(url))}</span></a>`;
    }
    case 'link_to_page': {
      const pageId = content.page_id || content.database_id;
      const slug = pageId && ctx.slugByPageId.get(normalizeId(pageId));
      return slug ? `<p>${nodeLink(ctx, slug)}</p>` : '';
    }
    case 'table': {
      const rows = (block.children || []).filter((row) => row.type === 'table_row');
      const body = rows.map((row, r) => {
        const cells = (row.table_row.cells || []).map((cell, c) => {
          const header = (content.has_column_header && r === 0) || (content.has_row_header && c === 0);
          const tag = header ? 'th' : 'td';
          const scope = header ? ` scope="${r === 0 && content.has_column_header ? 'col' : 'row'}"` : '';
          return `<${tag}${scope}>${renderRichText(cell, ctx)}</${tag}>`;
        }).join('');
        return `<tr>${cells}</tr>`;
      }).join('');
      return `<div class="table-wrap"><table>${body}</table></div>`;
    }
    case 'column_list':
      return `<div class="columns">${(block.children || []).map((column) => `<div class="column">${renderChildren(column, ctx, state)}</div>`).join('')}</div>`;
    case 'column':
    case 'synced_block':
      return children();
    case 'table_of_contents':
      state.hasToc = true;
      return '<nav class="toc" aria-label="Contents"><!--TOC--></nav>';
    default:
      // child_page, child_database, breadcrumb, unsupported, meeting_notes…
      return '';
  }
}

/** Collects the slugs a page links to: [[wiki links]], page mentions, Notion links and link_to_page blocks. */
export function extractLinks(blocks, ctx) {
  const targets = new Set();
  const fromRichText = (richText) => {
    for (const rt of richText || []) {
      const pageId = rt.mention?.page?.id || rt.mention?.link_to_page?.page_id || notionPageIdFromHref(rt.href || rt.text?.link?.url);
      if (pageId) {
        const slug = ctx.slugByPageId.get(normalizeId(pageId));
        if (slug) targets.add(slug);
      }
      if (rt.type === 'text' || !rt.type) {
        for (const match of (rt.plain_text || '').matchAll(WIKI_LINK)) {
          const slug = normalizeSlug(match[1]);
          if (ctx.nodesBySlug.has(slug)) targets.add(slug);
        }
      }
    }
  };
  const walk = (list) => {
    for (const block of list || []) {
      const content = block[block.type] || {};
      fromRichText(content.rich_text);
      fromRichText(content.caption);
      if (block.type === 'table_row') for (const cell of content.cells || []) fromRichText(cell);
      if (block.type === 'link_to_page') {
        const slug = ctx.slugByPageId.get(normalizeId(content.page_id));
        if (slug) targets.add(slug);
      }
      walk(block.children);
    }
  };
  walk(blocks);
  return targets;
}

/** Notion-hosted files (signed URLs that expire after an hour) that the build must download. */
export function collectHostedFiles(blocks) {
  const files = [];
  const walk = (list) => {
    for (const block of list || []) {
      const content = block[block.type];
      if (['image', 'video', 'audio', 'file', 'pdf'].includes(block.type) && content?.type === 'file' && content.file?.url) {
        files.push({ block, url: content.file.url });
      }
      walk(block.children);
    }
  };
  walk(blocks);
  return files;
}
