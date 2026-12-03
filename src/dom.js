/** Small DOM helpers shared by the UI modules. */

export const $ = (selector, root = document) => root.querySelector(selector);

/**
 * Creates an element. Text is always set with textContent, never parsed as HTML.
 * @param {string} tag
 * @param {Record<string, any>} [attrs] attributes; `text`, `className`, `dataset` and `on*` handlers are special
 * @param {(Node|string|null|false)[]} [children]
 */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'text') node.textContent = value;
    else if (key === 'className') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style') Object.assign(node.style, value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/** Accepts only colours shaped like #rgb / #rrggbb / #rrggbbaa (data comes from Notion). */
export function safeColor(value, fallback = '#818cf8') {
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value || '') ? value : fallback;
}

export function hexToRgba(hex, alpha) {
  let value = safeColor(hex).slice(1);
  if (value.length === 3) value = [...value].map((c) => c + c).join('');
  const n = parseInt(value.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isNarrow = () => matchMedia('(max-width: 700px)').matches;

/**
 * Drag with pointer events (mouse, touch and pen). Listeners exist only while a drag is
 * in progress, so nothing is left behind when the element goes away.
 * @param {HTMLElement} handle where the drag starts
 * @param {{ start?: (e: PointerEvent) => boolean|void, move: (dx: number, dy: number, e: PointerEvent) => void, end?: () => void, ignore?: string }} callbacks
 */
export function onDrag(handle, { start, move, end, ignore = 'button, a, input, select, textarea' }) {
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || (ignore && event.target.closest(ignore))) return;
    if (start && start(event) === false) return;
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const pointerId = event.pointerId;
    handle.setPointerCapture?.(pointerId);

    const onMove = (e) => {
      if (e.pointerId !== pointerId) return;
      move(e.clientX - startX, e.clientY - startY, e);
    };
    const onUp = (e) => {
      if (e.pointerId !== pointerId) return;
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      handle.releasePointerCapture?.(pointerId);
      end?.();
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  });
}

/** Keeps a fixed-position element inside the viewport after it is dragged. */
export function clampToViewport(element, margin = 8) {
  const rect = element.getBoundingClientRect();
  const maxLeft = Math.max(margin, window.innerWidth - Math.min(rect.width, window.innerWidth) - margin);
  const maxTop = Math.max(margin, window.innerHeight - 40);
  const left = Math.min(Math.max(rect.left, margin - rect.width + 80), maxLeft);
  const top = Math.min(Math.max(rect.top, margin), maxTop);
  element.style.left = `${left}px`;
  element.style.top = `${top}px`;
}

let toastTimer;
export function toast(message, ms = 4000) {
  const box = document.getElementById('toast');
  if (!box) return;
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, ms);
}
