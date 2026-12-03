/** Loads the static snapshot that scripts/build-content.mjs writes from Notion. */

let graphPromise = null;
const pages = new Map();

export function loadGraph() {
  graphPromise ??= fetch('/data/graph.json').then((response) => {
    if (!response.ok) throw new Error(`graph.json: HTTP ${response.status}`);
    return response.json();
  }).then((data) => {
    if (!Array.isArray(data.nodes) || !data.nodes.length) throw new Error('graph.json has no nodes');
    return data;
  });
  graphPromise.catch(() => { graphPromise = null; }); // allow a retry after a failure
  return graphPromise;
}

/** Rendered HTML for one page; '' when the page has no body yet. */
export function loadPage(slug) {
  if (!pages.has(slug)) {
    const request = fetch(`/data/pages/${encodeURIComponent(slug)}.json`).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    }).then((data) => String(data.html || ''));
    request.catch(() => pages.delete(slug));
    pages.set(slug, request);
  }
  return pages.get(slug);
}
