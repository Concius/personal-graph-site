/**
 * Turns Notion database rows and their blocks into the graph the site draws:
 * nodes, undirected links and cluster colours.
 */
import { normalizeSlug } from './ids.js';
import { createContext, extractLinks, plainText } from './render.js';

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

// Notion select-option colours, used for groups with no colours anywhere else.
const SELECT_COLORS = {
  default: '#a1a1aa', gray: '#a1a1aa', brown: '#c08457', orange: '#fb923c', yellow: '#facc15',
  green: '#4ade80', blue: '#60a5fa', purple: '#c084fc', pink: '#f472b6', red: '#f87171',
};

const prop = (props, name) => props?.[name];
const text = (p) => (p?.type === 'title' ? plainText(p.title) : plainText(p?.rich_text)).trim();
const hex = (value) => (HEX.test(value) ? value.toLowerCase() : '');

/** Reads one database row. Returns null for rows that should not be published. */
export function readRow(page) {
  const props = page.properties || {};
  const published = prop(props, 'Published');
  if (published && published.type === 'checkbox' && !published.checkbox) return null;

  const name = text(prop(props, 'Name')) || 'Untitled';
  const slug = normalizeSlug(text(prop(props, 'Slug')) || name);
  const select = prop(props, 'Group')?.select;
  const groupName = select?.name?.trim() || 'Meta';
  const weight = Number(prop(props, 'Weight')?.number);

  return {
    id: slug,
    pageId: page.id,
    name,
    groupName,
    group: normalizeSlug(groupName) || 'meta',
    groupSelectColor: select?.color || 'default',
    weight: Number.isFinite(weight) && weight > 0 ? weight : 3,
    description: text(prop(props, 'Description')),
    color: hex(text(prop(props, 'Color'))),
    bgLight: hex(text(prop(props, 'BgLight'))),
    bgDark: hex(text(prop(props, 'BgDark'))),
    updated: page.last_edited_time || null,
  };
}

function mostCommon(values) {
  const counts = new Map();
  for (const value of values) if (value) counts.set(value, (counts.get(value) || 0) + 1);
  let best = '';
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount) { best = value; bestCount = count; }
  }
  return best;
}

/**
 * @param {object[]} pages Notion page objects from the database query
 * @param {Map<string, object[]>} blocksByPageId block trees keyed by page.id
 * @param {object} clusterDefaults content/clusters.json
 */
export function buildGraph(pages, blocksByPageId, clusterDefaults = {}) {
  const rows = [];
  const seen = new Set();
  const warnings = [];

  for (const page of pages) {
    const row = readRow(page);
    if (!row) continue;
    if (!row.id) {
      warnings.push(`Skipped "${row.name}": it has no usable slug.`);
      continue;
    }
    if (seen.has(row.id)) {
      warnings.push(`Skipped "${row.name}": slug "${row.id}" is already used by another row.`);
      continue;
    }
    seen.add(row.id);
    rows.push(row);
  }
  rows.sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));

  // Clusters: Notion row colours (most common per group) > content/clusters.json > select colour.
  const clusters = {};
  for (const row of rows) {
    if (clusters[row.group]) continue;
    const members = rows.filter((r) => r.group === row.group);
    const defaults = clusterDefaults[row.group] || {};
    const fallback = SELECT_COLORS[row.groupSelectColor] || SELECT_COLORS.default;
    clusters[row.group] = {
      name: row.groupName,
      color: mostCommon(members.map((m) => m.color)) || defaults.color || fallback,
      bgLight: mostCommon(members.map((m) => m.bgLight)) || defaults.bgLight || '#e4e4e7',
      bgDark: mostCommon(members.map((m) => m.bgDark)) || defaults.bgDark || '#18181b',
    };
  }

  const nodes = rows.map((row) => ({
    id: row.id,
    pageId: row.pageId,
    name: row.name,
    group: row.group,
    weight: row.weight,
    description: row.description,
    updated: row.updated,
    hasContent: (blocksByPageId.get(row.pageId) || []).length > 0,
  }));

  const ctx = createContext({ nodes });
  const links = [];
  const linkKeys = new Set();
  for (const node of nodes) {
    for (const target of extractLinks(blocksByPageId.get(node.pageId) || [], ctx)) {
      if (target === node.id) continue;
      const key = [node.id, target].sort().join('::');
      if (linkKeys.has(key)) continue;
      linkKeys.add(key);
      links.push({ source: node.id, target });
    }
  }

  return { nodes, links, clusters, warnings };
}
