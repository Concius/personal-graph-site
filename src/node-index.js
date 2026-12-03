/**
 * The page list: every page as a plain link, grouped by cluster.
 * It is the keyboard and screen-reader way into the graph, and crawlers read
 * the copy that scripts/prerender.mjs writes into the HTML.
 */
import { $, el, isNarrow, safeColor } from './dom.js';
import { pathFor } from './router.js';

export function initNodeIndex({ nodes, clusters, onOpen }) {
  const nav = $('#node-index');
  const toggle = $('#node-index-toggle');

  const groups = new Map();
  for (const node of nodes) {
    if (!groups.has(node.group)) groups.set(node.group, []);
    groups.get(node.group).push(node);
  }

  nav.replaceChildren(...[...groups].flatMap(([key, members]) => {
    const cluster = clusters[key];
    return [
      el('h2', { text: cluster?.name || key }),
      el('ul', {}, members.map((node) => el('li', {}, [
        el('a', { href: pathFor(node.id), dataset: { node: node.id } }, [
          el('span', { className: 'dot', 'aria-hidden': 'true', style: { background: safeColor(cluster?.color) } }),
          node.name,
        ]),
        node.description ? el('span', { className: 'desc', text: node.description }) : null,
      ]))),
    ];
  }));

  const setOpen = (open) => {
    nav.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) nav.querySelector('a')?.focus();
  };

  toggle.addEventListener('click', () => setOpen(nav.hidden));
  nav.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { setOpen(false); toggle.focus(); }
  });
  document.addEventListener('pointerdown', (event) => {
    if (!nav.hidden && !nav.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
  });

  nav.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-node]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    const node = nodes.find((n) => n.id === link.dataset.node);
    if (!node) return;
    event.preventDefault();
    if (isNarrow()) setOpen(false);
    onOpen(node);
  });
}
