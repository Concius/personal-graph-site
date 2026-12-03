/** Search box (an ARIA combobox) that filters pages and dims the rest of the graph. */
import { $, el, safeColor } from './dom.js';

export function nodeMatches(node, query, clusters) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [node.name, node.id, node.description, clusters[node.group]?.name]
    .some((value) => value && value.toLowerCase().includes(q));
}

/**
 * @param {{ nodes: object[], clusters: object, onOpen: (node: object) => void, onQuery: (query: string) => void }} options
 */
export function initSearch({ nodes, clusters, onOpen, onQuery }) {
  const input = $('#search-input');
  const list = $('#search-results');
  let matches = [];
  let active = -1;

  const close = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  };

  const setActive = (index) => {
    active = index;
    [...list.children].forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
    const current = list.children[index];
    if (current?.id) {
      input.setAttribute('aria-activedescendant', current.id);
      current.scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  };

  const choose = (node) => {
    input.value = '';
    onQuery('');
    close();
    onOpen(node);
  };

  const update = () => {
    const query = input.value;
    onQuery(query);
    if (!query.trim()) { close(); return; }
    matches = nodes.filter((node) => nodeMatches(node, query, clusters));
    list.replaceChildren(...(matches.length
      ? matches.map((node, i) => {
        const cluster = clusters[node.group];
        return el('li', {
          id: `search-option-${i}`,
          role: 'option',
          className: 'search-option',
          'aria-selected': 'false',
          onpointerdown: (event) => event.preventDefault(), // keep focus in the input
          onclick: () => choose(node),
        }, [
          el('span', { className: 'name' }, [
            el('span', { className: 'dot', 'aria-hidden': 'true', style: { background: safeColor(cluster?.color) } }),
            node.name,
          ]),
          el('span', { className: 'cluster', text: cluster?.name || '' }),
        ]);
      })
      : [el('li', { className: 'search-empty', role: 'option', 'aria-disabled': 'true', text: 'No matching pages' })]));
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    setActive(matches.length ? 0 : -1);
  };

  input.addEventListener('input', update);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' && matches.length) { event.preventDefault(); setActive((active + 1) % matches.length); }
    else if (event.key === 'ArrowUp' && matches.length) { event.preventDefault(); setActive((active - 1 + matches.length) % matches.length); }
    else if (event.key === 'Enter' && matches[active]) { event.preventDefault(); choose(matches[active]); }
    else if (event.key === 'Escape') { input.value = ''; onQuery(''); close(); input.blur(); }
  });
  input.addEventListener('blur', () => setTimeout(close, 100));
  input.addEventListener('focus', () => { if (input.value.trim()) update(); });

  document.addEventListener('keydown', (event) => {
    const typing = event.target.closest?.('input, textarea, [contenteditable="true"]');
    if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      input.focus();
    }
  });
}
