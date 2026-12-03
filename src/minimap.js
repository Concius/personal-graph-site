/**
 * Top-down minimap of the graph. Redraws about 12 times a second, and only while
 * it is visible, the tab is in front and the graph is still moving.
 */
import { $, clampToViewport, onDrag, safeColor } from './dom.js';
import { onSettingsChange, settings } from './settings.js';

export function initMinimap(graph, clusters, { onPick }) {
  const container = $('#minimap-container');
  const canvas = $('#minimap');
  const header = $('#minimap-header');
  if (!canvas || !container) return;
  const context = canvas.getContext('2d');
  let zoom = 1;
  let view = { cx: 0, cy: 0, scale: 1 };
  let timer = null;
  let lastSignature = '';

  // offsetParent is always null for position:fixed, so check the computed style instead.
  const visible = () => settings.showMinimap && !document.hidden && !container.hidden && getComputedStyle(container).display !== 'none';

  function fit() {
    const xs = graph.nodes.filter((n) => n.x !== undefined);
    if (!xs.length) return;
    const minX = Math.min(...xs.map((n) => n.x)); const maxX = Math.max(...xs.map((n) => n.x));
    const minY = Math.min(...xs.map((n) => n.y)); const maxY = Math.max(...xs.map((n) => n.y));
    const span = Math.max(maxX - minX, maxY - minY, 60);
    view = { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, scale: (Math.min(canvas.width, canvas.height) * 0.8 / span) * zoom };
  }

  const toCanvas = (x, y) => [canvas.width / 2 + (x - view.cx) * view.scale, canvas.height / 2 - (y - view.cy) * view.scale];

  function draw() {
    const camera = graph.camera();
    const signature = graph.nodes.map((n) => `${Math.round(n.x)},${Math.round(n.y)}`).join(';') +
      `|${camera.position.x.toFixed(1)},${camera.position.y.toFixed(1)}|${zoom}`;
    if (signature === lastSignature) return; // nothing moved
    lastSignature = signature;
    fit();
    context.clearRect(0, 0, canvas.width, canvas.height);

    context.lineWidth = 1.5;
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    for (const link of graph.links) {
      const s = link.source; const t = link.target;
      if (typeof s !== 'object' || typeof t !== 'object' || s.x === undefined || t.x === undefined) continue;
      context.beginPath();
      context.moveTo(...toCanvas(s.x, s.y));
      context.lineTo(...toCanvas(t.x, t.y));
      context.stroke();
    }
    for (const node of graph.nodes) {
      if (node.x === undefined) continue;
      context.beginPath();
      context.arc(...toCanvas(node.x, node.y), 3 + Math.cbrt(node.weight || 1) * 1.5, 0, Math.PI * 2);
      context.fillStyle = safeColor(clusters[node.group]?.color);
      context.fill();
    }
    // The camera, projected the same way as the nodes.
    const [camX, camY] = toCanvas(camera.position.x, camera.position.y);
    const clampedX = Math.min(Math.max(camX, 8), canvas.width - 8);
    const clampedY = Math.min(Math.max(camY, 8), canvas.height - 8);
    context.beginPath();
    context.arc(clampedX, clampedY, 7, 0, Math.PI * 2);
    context.fillStyle = '#f59e0b';
    context.fill();
    context.lineWidth = 3;
    context.strokeStyle = '#fff';
    context.stroke();
  }

  function schedule() {
    if (timer || !visible()) return;
    timer = setInterval(() => {
      if (!visible()) { clearInterval(timer); timer = null; return; }
      draw();
    }, 80);
  }

  document.addEventListener('visibilitychange', schedule);
  onSettingsChange(() => { lastSignature = ''; schedule(); });
  window.addEventListener('resize', schedule);
  container.addEventListener('pointerenter', schedule);
  schedule();

  $('#minimap-zoom-in')?.addEventListener('click', () => { zoom = Math.min(4, zoom * 1.25); lastSignature = ''; draw(); });
  $('#minimap-zoom-out')?.addEventListener('click', () => { zoom = Math.max(0.25, zoom / 1.25); lastSignature = ''; draw(); });

  canvas.addEventListener('click', (event) => {
    const rect = canvas.getBoundingClientRect();
    const px = (event.clientX - rect.left) * (canvas.width / rect.width);
    const py = (event.clientY - rect.top) * (canvas.height / rect.height);
    let best = null;
    let bestDistance = Infinity;
    for (const node of graph.nodes) {
      if (node.x === undefined) continue;
      const [x, y] = toCanvas(node.x, node.y);
      const distance = Math.hypot(x - px, y - py);
      if (distance < bestDistance) { best = node; bestDistance = distance; }
    }
    if (best && bestDistance < 30) onPick(best);
  });

  let startLeft = 0;
  let startTop = 0;
  onDrag(header, {
    start: () => {
      const rect = container.getBoundingClientRect();
      startLeft = rect.left;
      startTop = rect.top;
      Object.assign(container.style, { left: `${startLeft}px`, top: `${startTop}px`, right: 'auto', bottom: 'auto' });
      return true;
    },
    move: (dx, dy) => {
      container.style.left = `${startLeft + dx}px`;
      container.style.top = `${startTop + dy}px`;
    },
    end: () => clampToViewport(container),
  });

  return { refresh: () => { lastSignature = ''; schedule(); } };
}
