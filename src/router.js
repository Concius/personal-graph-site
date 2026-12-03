/** One URL per page: "/" is the home page, "/<slug>" every other page. */
import site from '../site.config.js';

const HOME = site.openOnStart || 'home';

export function pathFor(slug) {
  return slug === HOME ? '/' : `/${encodeURIComponent(slug)}`;
}

/** The slug in the address bar, or null on "/". */
export function slugFromLocation() {
  const path = decodeURIComponent(location.pathname).replace(/^\/+|\/+$/g, '');
  return path ? path.toLowerCase() : null;
}

export function titleFor(node) {
  return node && node.id !== HOME ? `${node.name} — ${site.name}` : site.title;
}

/** Records that `node` is the page being read. */
export function showInUrl(node, { replace = false } = {}) {
  const path = node ? pathFor(node.id) : '/';
  document.title = titleFor(node);
  if (location.pathname === path) return;
  const state = { slug: node?.id ?? null };
  if (replace) history.replaceState(state, '', path);
  else history.pushState(state, '', path);
}

export function onNavigate(callback) {
  window.addEventListener('popstate', () => callback(slugFromLocation()));
}
