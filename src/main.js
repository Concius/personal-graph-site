import './styles.css';
import site from '../site.config.js';
import { $, el, toast } from './dom.js';
import { loadGraph } from './data.js';
import { effectsOn, initSettings, onSettingsChange, refreshThemePreviews, setSetting, settings } from './settings.js';
import { currentBackground, onBackgroundChange, setActiveCluster, setClusters } from './background.js';
import { initSearch, nodeMatches } from './search.js';
import { initNodeIndex } from './node-index.js';
import { activeWindowNode, initWindows, openPage } from './windows.js';
import { onNavigate, showInUrl, slugFromLocation } from './router.js';
import { initMusic } from './music.js';
import { initHelp } from './help.js';

let graph = null;
let pendingFocus = null;
let pushNext = false;
let effects = null;
let effectsBusy = false;

// Each part starts on its own, so one failure (say, no WebGL) does not take the others down.
function safely(name, fn) {
  try {
    return fn();
  } catch (error) {
    console.error(`[${name}]`, error);
    return undefined;
  }
}

safely('settings', initSettings);
safely('music', initMusic);
safely('help', initHelp);

/** Turns the lighting-and-water look on or off to match the setting. */
async function syncEffects() {
  if (!graph || effectsBusy) return;
  const want = effectsOn();
  if (want && !effects) {
    effectsBusy = true;
    try {
      const { enableEffects } = await import('./effects.js');
      effects = await enableEffects(graph, {
        colors: currentBackground(),
        onSlow: () => {
          if (settings.effects !== 'auto') return; // the visitor asked for them: leave them on
          setSetting('effects', 'off');
          toast('Lighting and water were turned off to keep the graph smooth. You can turn them back on in Settings.', 8000);
        },
      });
    } catch (error) {
      console.error('[effects]', error);
      effects = null;
      toast('Lighting and water could not start in this browser.');
    } finally {
      effectsBusy = false;
    }
    if (!effectsOn()) syncEffects();
  } else if (!want && effects) {
    effects.disable();
    effects = null;
  }
}
onSettingsChange(() => { syncEffects(); });
onBackgroundChange((colors) => effects?.setColors(colors));

function setStatus(text, kind = 'loading', action = null) {
  const container = $('#graph-container');
  let status = $('#graph-status');
  if (!text) { status?.remove(); return; }
  if (!status) {
    status = el('div', { id: 'graph-status' });
    container.append(status);
  }
  status.className = `graph-status ${kind}`;
  status.replaceChildren(el('p', { text }), action);
}

async function start() {
  let data;
  try {
    data = await loadGraph();
  } catch (error) {
    console.error(error);
    setStatus('The pages could not be loaded.', 'error', el('button', { type: 'button', className: 'icon-btn', onclick: () => { setStatus('Loading the graph…'); start(); }, text: 'Try again' }));
    return;
  }

  const { nodes, clusters } = data;
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  setClusters(clusters);
  refreshThemePreviews();
  setActiveCluster(nodesById.get(site.openOnStart)?.group || nodes[0].group);

  const openNode = (node, { asTabOf = null, push = true, fly = true, focus = true } = {}) => {
    pushNext = push;
    openPage(node, { asTabOf, focus });
    pushNext = false;
    if (fly) {
      if (graph) graph.focusNode(node);
      else pendingFocus = node;
    }
  };

  initWindows({
    clusters,
    nodesById,
    openInTabs: () => settings.openInTabs,
    onActivate: (node) => {
      setActiveCluster(node.group);
      showInUrl(node, { replace: !pushNext });
    },
    onLinkOpen: (node, opts) => openNode(node, opts),
    onClosed: () => {
      const node = activeWindowNode();
      if (node) setActiveCluster(node.group);
      showInUrl(node, { replace: true });
    },
  });

  safely('search', () => initSearch({
    nodes,
    clusters,
    onOpen: (node) => openNode(node),
    onQuery: (query) => graph?.setHighlight(query.trim()
      ? new Set(nodes.filter((n) => nodeMatches(n, query, clusters)).map((n) => n.id))
      : null),
  }));
  safely('page list', () => initNodeIndex({ nodes, clusters, onOpen: (node) => openNode(node) }));

  // The server-rendered copy of the page is for crawlers and no-JS readers only.
  $('#static-content')?.remove();

  const routeTo = (slug, { initial = false } = {}) => {
    if (!slug) {
      // "/" is the home page: open it on arrival, and again when Back leads here.
      const home = nodesById.get(site.openOnStart);
      if (home) openNode(home, { push: false, fly: !initial, focus: !initial });
      else document.title = site.title;
      return;
    }
    const node = nodesById.get(slug);
    if (node) openNode(node, { push: false, focus: !initial });
    else if (initial) toast(`There is no page at /${slug}. Here is the graph instead.`, 6000);
  };
  routeTo(slugFromLocation(), { initial: true });
  onNavigate((slug) => routeTo(slug));

  // The 3D view arrives last; everything above already works without it.
  try {
    const { createGraph } = await import('./graph.js');
    graph = await createGraph($('#graph-container'), data, {
      onNodeClick: (node) => openNode(nodesById.get(node.id) || node),
    });
    setStatus(null);
    syncEffects();
    const { initMinimap } = await import('./minimap.js');
    safely('minimap', () => initMinimap(graph, clusters, {
      onPick: (node) => { graph.focusNode(node); setActiveCluster(node.group); },
    }));
    if (pendingFocus) {
      const node = pendingFocus;
      pendingFocus = null;
      setTimeout(() => graph.focusNode(node), 1200); // let the layout settle first
    }
  } catch (error) {
    console.error('[graph]', error);
    setStatus('The 3D view is not available in this browser. Use Pages or search to read the site.', 'error');
    document.querySelector('.toggle-switch[data-setting="effects"]')?.setAttribute('aria-disabled', 'true');
    const minimap = $('#minimap-container');
    if (minimap) minimap.hidden = true;
  }
}

start();
