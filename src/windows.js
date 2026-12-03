/** Content windows with tabs, minimize/maximize, dragging and resizing. */
import { $, clampToViewport, el, isNarrow, onDrag, safeColor } from './dom.js';
import { loadPage } from './data.js';

const windows = new Map();
let counter = 0;
let zIndex = 200;
let lastActive = null;
let ctx = null;

/**
 * @param {object} options
 * @param {object} options.clusters
 * @param {Map<string, object>} options.nodesById
 * @param {(node: object, how: {windowId: string}) => void} options.onActivate a tab became the one being read
 * @param {(node: object, opts: {asTabOf?: string}) => void} options.onLinkOpen a link to another page was followed
 * @param {() => void} options.onClosed a window closed
 * @param {() => boolean} options.openInTabs
 */
export function initWindows(options) {
  ctx = options;
}

const sizeFor = (node) => (node.group === 'core' ? { width: 660, height: 520 } : { width: 580, height: 480 });

/** Opens a page: focuses its tab if it is already open, else adds a tab or a window. */
export function openPage(node, { asTabOf = null, focus = true } = {}) {
  for (const [windowId, win] of windows) {
    const tab = win.tabs.find((t) => t.node.id === node.id);
    if (tab) {
      restore(windowId);
      selectTab(windowId, tab.id, { focus });
      return windowId;
    }
  }
  if (asTabOf && windows.has(asTabOf)) {
    addTab(asTabOf, node, { focus });
    return asTabOf;
  }
  return createWindow(node, { focus });
}

export function activeWindowNode() {
  const win = windows.get(lastActive);
  return win ? win.tabs.find((t) => t.id === win.activeTabId)?.node : null;
}

export function hasOpenWindows() {
  return windows.size > 0;
}

function createWindow(node, { focus }) {
  const windowId = `window-${++counter}`;
  const size = sizeFor(node);
  const offset = (windows.size % 6) * 30;
  const width = Math.min(size.width, window.innerWidth - 40);
  const height = Math.min(size.height, window.innerHeight - 150);

  const titleText = el('span', { className: 'window-title-text', id: `${windowId}-title` });
  const titleDot = el('span', { className: 'window-title-dot', 'aria-hidden': 'true' });
  const minimizeBtn = el('button', { type: 'button', className: 'minimize-btn', 'aria-label': 'Minimize window', title: 'Minimize' }, ['−']);
  const maximizeBtn = el('button', { type: 'button', className: 'maximize-btn', 'aria-label': 'Maximize window', 'aria-pressed': 'false', title: 'Maximize' }, ['□']);
  const closeBtn = el('button', { type: 'button', className: 'close-btn', 'aria-label': 'Close window', title: 'Close' }, ['×']);
  const header = el('div', { className: 'window-header' }, [
    el('div', { className: 'window-title' }, [titleDot, titleText]),
    el('div', { className: 'window-controls' }, [minimizeBtn, maximizeBtn, closeBtn]),
  ]);
  const tabList = el('div', { className: 'window-tabs', role: 'group', 'aria-label': 'Pages open in this window', hidden: true });
  const body = el('div', { className: 'window-body' });
  const handles = ['right', 'bottom', 'corner'].map((side) => el('div', { className: `resize-handle ${side}`, 'aria-hidden': 'true' }));

  const element = el('section', {
    className: 'content-window',
    id: windowId,
    role: 'dialog',
    'aria-labelledby': `${windowId}-title`,
    style: {
      width: `${width}px`,
      height: `${height}px`,
      left: `${Math.min(100 + offset, Math.max(10, window.innerWidth - width - 20))}px`,
      top: `${80 + offset}px`,
    },
  }, [header, tabList, body, ...handles]);

  $('#windows-container').append(element);
  const win = { id: windowId, element, header, tabList, body, titleText, titleDot, maximizeBtn, tabs: [], activeTabId: null, minimized: false, maximized: false };
  windows.set(windowId, win);

  minimizeBtn.addEventListener('click', () => minimize(windowId));
  maximizeBtn.addEventListener('click', () => toggleMaximize(windowId));
  closeBtn.addEventListener('click', () => closeWindow(windowId));
  element.addEventListener('pointerdown', () => activate(windowId));
  element.addEventListener('focusin', () => activate(windowId));
  element.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.stopPropagation(); closeWindow(windowId); }
  });
  element.addEventListener('click', (event) => onContentClick(event, windowId));
  header.addEventListener('dblclick', (event) => { if (!event.target.closest('button')) toggleMaximize(windowId); });

  setupDrag(win);
  setupResize(win, handles);
  addTab(windowId, node, { focus });
  return windowId;
}

function addTab(windowId, node, { focus }) {
  const win = windows.get(windowId);
  const tabId = `${windowId}-tab-${++counter}`;
  const panel = el('div', {
    className: 'tab-content',
    id: `${tabId}-panel`,
    tabindex: '-1',
  }, [el('p', { className: 'loading-text', text: 'Loading…' })]);
  win.body.append(panel);
  const tab = { id: tabId, node, panel, loaded: false };
  win.tabs.push(tab);
  renderTabs(win);
  selectTab(windowId, tabId, { focus });
  loadTab(tab);
}

async function loadTab(tab) {
  const { node, panel } = tab;
  const heading = el('h1', { tabindex: '-1', text: node.name });
  let content;
  try {
    const html = await loadPage(node.id);
    content = el('div', { className: 'prose' });
    if (html.trim()) {
      content.innerHTML = html; // rendered and escaped at build time by lib/render.js
    } else {
      content.append(el('p', { text: node.description || 'Nothing here yet.' }));
      if (node.description) content.append(el('p', { className: 'empty-note', text: 'More on this page soon.' }));
    }
  } catch {
    content = el('div', { className: 'prose' }, [
      el('p', { text: node.description || '' }),
      el('p', { className: 'empty-note', text: 'This page could not be loaded. Check your connection and open it again.' }),
    ]);
  }
  const hadFocus = panel.contains(document.activeElement) || document.activeElement === panel;
  panel.replaceChildren(heading, content);
  tab.loaded = true;
  if (hadFocus) heading.focus();
}

function renderTabs(win) {
  const many = win.tabs.length > 1;
  win.tabList.hidden = !many;
  win.tabList.replaceChildren(...(!many ? [] : win.tabs.map((tab) => {
    const cluster = ctx.clusters[tab.node.group];
    const selected = tab.id === win.activeTabId;
    return el('div', { className: `window-tab${selected ? ' selected' : ''}` }, [
      el('span', { className: 'tab-dot', 'aria-hidden': 'true', style: { background: safeColor(cluster?.color) } }),
      el('button', {
        type: 'button',
        id: `${tab.id}-button`,
        className: 'tab-title',
        'aria-current': selected ? 'true' : null,
        'aria-controls': tab.panel.id,
        onclick: () => selectTab(win.id, tab.id, { focus: false }),
        onkeydown: (event) => onTabKey(event, win, tab),
        text: tab.node.name,
      }),
      el('button', { type: 'button', className: 'tab-close', 'aria-label': `Close ${tab.node.name}`, onclick: () => closeTab(win.id, tab.id), text: '×' }),
    ]);
  })));
}

function onTabKey(event, win, tab) {
  const index = win.tabs.indexOf(tab);
  let next = null;
  if (event.key === 'ArrowRight') next = win.tabs[(index + 1) % win.tabs.length];
  if (event.key === 'ArrowLeft') next = win.tabs[(index - 1 + win.tabs.length) % win.tabs.length];
  if (event.key === 'Delete') { closeTab(win.id, tab.id); return; }
  if (next) {
    event.preventDefault();
    selectTab(win.id, next.id, { focus: false });
    document.getElementById(`${next.id}-button`)?.focus();
  }
}

function selectTab(windowId, tabId, { focus }) {
  const win = windows.get(windowId);
  const tab = win?.tabs.find((t) => t.id === tabId);
  if (!tab) return;
  win.activeTabId = tabId;
  for (const t of win.tabs) t.panel.hidden = t.id !== tabId;
  renderTabs(win);
  const cluster = ctx.clusters[tab.node.group];
  win.titleText.textContent = tab.node.name;
  win.titleDot.style.background = safeColor(cluster?.color);
  activate(windowId, { force: true });
  if (focus) (tab.panel.querySelector('h1') || tab.panel).focus({ preventScroll: true });
}

function activate(windowId, { force = false } = {}) {
  const win = windows.get(windowId);
  if (!win) return;
  win.element.style.zIndex = String(++zIndex);
  if (lastActive === windowId && !force) return;
  lastActive = windowId;
  const tab = win.tabs.find((t) => t.id === win.activeTabId);
  if (tab) ctx.onActivate(tab.node, { windowId });
}

function closeTab(windowId, tabId) {
  const win = windows.get(windowId);
  if (!win) return;
  if (win.tabs.length === 1) { closeWindow(windowId); return; }
  const index = win.tabs.findIndex((t) => t.id === tabId);
  const [tab] = win.tabs.splice(index, 1);
  tab.panel.remove();
  if (win.activeTabId === tabId) selectTab(windowId, win.tabs[Math.max(0, index - 1)].id, { focus: true });
  else renderTabs(win);
}

function closeWindow(windowId) {
  const win = windows.get(windowId);
  if (!win) return;
  win.element.remove();
  windows.delete(windowId);
  if (lastActive === windowId) lastActive = [...windows.keys()].filter((id) => !windows.get(id).minimized).pop() || null;
  updateTaskbar();
  ctx.onClosed();
}

function minimize(windowId) {
  const win = windows.get(windowId);
  if (!win) return;
  win.minimized = true;
  win.element.classList.add('minimized');
  if (lastActive === windowId) lastActive = null;
  updateTaskbar();
  $('#taskbar').querySelector(`[data-window="${windowId}"]`)?.focus();
}

function restore(windowId) {
  const win = windows.get(windowId);
  if (!win || !win.minimized) return;
  win.minimized = false;
  win.element.classList.remove('minimized');
  updateTaskbar();
}

function toggleMaximize(windowId) {
  const win = windows.get(windowId);
  if (!win || isNarrow()) return;
  win.maximized = !win.maximized;
  win.element.classList.toggle('maximized', win.maximized);
  win.maximizeBtn.textContent = win.maximized ? '❐' : '□';
  win.maximizeBtn.setAttribute('aria-pressed', String(win.maximized));
  win.maximizeBtn.setAttribute('aria-label', win.maximized ? 'Restore window size' : 'Maximize window');
}

function updateTaskbar() {
  const bar = $('#taskbar');
  const minimized = [...windows.values()].filter((w) => w.minimized);
  bar.hidden = minimized.length === 0;
  document.body.classList.toggle('has-taskbar', minimized.length > 0);
  bar.replaceChildren(...minimized.map((win) => {
    const tab = win.tabs.find((t) => t.id === win.activeTabId) || win.tabs[0];
    const cluster = ctx.clusters[tab.node.group];
    const extra = win.tabs.length > 1 ? ` (${win.tabs.length})` : '';
    return el('button', {
      type: 'button',
      className: 'taskbar-item',
      dataset: { window: win.id },
      'aria-label': `Restore ${tab.node.name}${extra}`,
      onclick: () => { restore(win.id); selectTab(win.id, win.activeTabId, { focus: true }); },
    }, [el('span', { className: 'dot', 'aria-hidden': 'true', style: { background: safeColor(cluster?.color) } }), `${tab.node.name}${extra}`]);
  }));
}

function onContentClick(event, windowId) {
  const link = event.target.closest('a');
  if (!link || !link.closest('.tab-content')) return;
  const href = link.getAttribute('href') || '';

  if (href.startsWith('#')) {
    // Table-of-contents links scroll inside the window instead of changing the URL.
    event.preventDefault();
    const target = link.closest('.tab-content').querySelector(`#${CSS.escape(decodeURIComponent(href.slice(1)))}`);
    target?.scrollIntoView({ block: 'start' });
    return;
  }

  if (!link.classList.contains('node-link')) return;
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return; // browser tab
  const node = ctx.nodesById.get(link.dataset.node);
  if (!node) return;
  event.preventDefault();
  ctx.onLinkOpen(node, { asTabOf: ctx.openInTabs() ? windowId : null });
}

function setupDrag(win) {
  let startLeft = 0;
  let startTop = 0;
  onDrag(win.header, {
    start: () => {
      if (win.maximized || isNarrow()) return false;
      startLeft = win.element.offsetLeft;
      startTop = win.element.offsetTop;
      return true;
    },
    move: (dx, dy) => {
      win.element.style.left = `${startLeft + dx}px`;
      win.element.style.top = `${startTop + dy}px`;
    },
    end: () => clampToViewport(win.element),
  });
}

function setupResize(win, handles) {
  for (const handle of handles) {
    let startWidth = 0;
    let startHeight = 0;
    onDrag(handle, {
      ignore: null,
      start: () => {
        if (win.maximized || isNarrow()) return false;
        startWidth = win.element.offsetWidth;
        startHeight = win.element.offsetHeight;
        return true;
      },
      move: (dx, dy) => {
        if (!handle.classList.contains('bottom')) win.element.style.width = `${Math.max(300, startWidth + dx)}px`;
        if (!handle.classList.contains('right')) win.element.style.height = `${Math.max(200, startHeight + dy)}px`;
      },
    });
  }
}
