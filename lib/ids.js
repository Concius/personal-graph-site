/** Helpers for Notion IDs and URLs, shared by the build and the tests. */

/** Notion IDs appear with and without dashes; compare them in one form. */
export function normalizeId(id) {
  return String(id || '').replace(/-/g, '').toLowerCase();
}

const NOTION_HOSTS = /(^|\.)notion\.(so|site|com)$/i;

/**
 * Returns the 32-character page ID a link points to when it is a link into Notion
 * (a relative "/<id>" link or a notion.so / notion.site URL), otherwise null.
 */
export function notionPageIdFromHref(href) {
  if (!href) return null;
  let url;
  try {
    url = new URL(href, 'https://www.notion.so');
  } catch {
    return null;
  }
  const internal = href.startsWith('/') || NOTION_HOSTS.test(url.hostname);
  if (!internal) return null;
  const match = url.pathname.match(/([0-9a-f]{32})(?:$|[^0-9a-f])/i) ||
    url.pathname.replace(/-/g, '').match(/([0-9a-f]{32})$/i);
  return match ? match[1].toLowerCase() : null;
}

/**
 * Slug used for node IDs, URLs, file names and [[wiki links]]:
 * lowercase ASCII letters, digits, "-" and "_". "My Page" and "my-page" are the same slug.
 */
export function normalizeSlug(slug) {
  return String(slug || '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
