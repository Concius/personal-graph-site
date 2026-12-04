/**
 * The 3D force graph. Loaded with import() so the page, search and windows work
 * before (and without) three.js and WebGL.
 */
import { escapeHtml } from './escape.js';
import { reducedMotion, safeColor } from './dom.js';

const DIM_COLOR = '#2a2a2e';

/**
 * @param {HTMLElement} container
 * @param {{nodes: object[], links: object[], clusters: object}} data
 * @param {{ onNodeClick: (node: object) => void }} callbacks
 */
export async function createGraph(container, data, { onNodeClick }) {
  const [{ default: ForceGraph3D }, THREE] = await Promise.all([import('3d-force-graph'), import('three')]);

  const { clusters } = data;
  const geometries = new Map();
  const meshes = new Map();
  let highlight = null; // null = everything lit, else a Set of node IDs
  let materialKind = 'lambert'; // 'standard' when the lighting effects are on
  let cameraFloor = null; // with water on, the camera stays above this height
  let cameraTouched = false; // once the visitor or a page moves the camera, stop re-framing the graph

  const radiusOf = (node) => Math.cbrt(node.weight || 1) * 4;
  const geometryFor = (radius) => {
    const key = radius.toFixed(2);
    if (!geometries.has(key)) geometries.set(key, new THREE.SphereGeometry(radius, 32, 24));
    return geometries.get(key);
  };
  const baseColor = (node) => safeColor(clusters[node.group]?.color, '#818cf8');
  const makeMaterial = (node) => (materialKind === 'standard'
    ? new THREE.MeshStandardMaterial({ color: baseColor(node), roughness: 0.32, metalness: 0.12, transparent: true, opacity: 0.95 })
    : new THREE.MeshLambertMaterial({ color: baseColor(node), transparent: true, opacity: 0.92 }));

  // Orbit controls keep "up" pointing up, which a horizon and water need.
  const graph = new ForceGraph3D(container, { controlType: 'orbit', rendererConfig: { antialias: true, alpha: true, powerPreference: 'default' } })
    .width(container.clientWidth || window.innerWidth)
    .height(container.clientHeight || window.innerHeight)
    .backgroundColor('rgba(0,0,0,0)')
    .showNavInfo(false)
    .nodeLabel((node) => `<div class="graph-label">${escapeHtml(node.name)}</div>`)
    .nodeThreeObject((node) => {
      const mesh = new THREE.Mesh(geometryFor(radiusOf(node)), makeMaterial(node));
      meshes.set(node.id, mesh);
      return mesh;
    })
    .nodeThreeObjectExtend(false)
    .linkColor((link) => {
      if (highlight) return 'rgba(255,255,255,0.06)';
      const source = typeof link.source === 'object' ? link.source : data.nodes.find((n) => n.id === link.source);
      return `${baseColor(source || {})}66`;
    })
    .linkWidth(1.5)
    .linkOpacity(0.8)
    .onNodeClick((node) => onNodeClick(node))
    .onNodeHover((node) => { container.style.cursor = node ? 'pointer' : ''; })
    .warmupTicks(80)
    .cooldownTime(4000)
    .onEngineStop(() => { if (!cameraTouched) graph.zoomToFit(reducedMotion() ? 0 : 600, 60); })
    .graphData({ nodes: data.nodes, links: data.links });

  for (const type of ['pointerdown', 'wheel', 'touchstart']) {
    container.addEventListener(type, () => { cameraTouched = true; }, { passive: true, once: true });
  }
  // Frame the graph as soon as the warm-up layout exists, and again when it settles (onEngineStop).
  setTimeout(() => { if (!cameraTouched) graph.zoomToFit(0, 60); }, 350);

  // Pull each cluster together, and pull everything gently toward the centre so
  // unlinked nodes do not drift off screen.
  graph.d3Force('cluster', (alpha) => {
    const centers = {};
    for (const node of data.nodes) {
      const c = (centers[node.group] ||= { x: 0, y: 0, z: 0, n: 0 });
      c.x += node.x || 0; c.y += node.y || 0; c.z += node.z || 0; c.n++;
    }
    for (const node of data.nodes) {
      const c = centers[node.group];
      if (!c || node.x === undefined) continue;
      node.vx += (c.x / c.n - node.x) * alpha * 0.3 - node.x * alpha * 0.04;
      node.vy += (c.y / c.n - node.y) * alpha * 0.3 - node.y * alpha * 0.04;
      node.vz += (c.z / c.n - node.z) * alpha * 0.3 - node.z * alpha * 0.04;
    }
  });
  graph.d3Force('charge').strength(-140);
  graph.d3Force('link').distance(60);

  const resize = () => graph.width(container.clientWidth || window.innerWidth).height(container.clientHeight || window.innerHeight);
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) graph.pauseAnimation();
    else graph.resumeAnimation();
  });

  const applyHighlight = () => {
    for (const node of data.nodes) {
      const mesh = meshes.get(node.id);
      if (!mesh) continue;
      const lit = !highlight || highlight.has(node.id);
      mesh.material.color.set(lit ? baseColor(node) : DIM_COLOR);
      mesh.material.opacity = lit ? (materialKind === 'standard' ? 0.95 : 0.92) : 0.18;
    }
  };

  return {
    nodes: data.nodes,
    links: data.links,
    THREE,
    instance: graph,
    camera: () => graph.camera(),

    /** Flies the camera toward a node from the side it is already viewed from, far enough back to see its neighbours. */
    focusNode(node) {
      cameraTouched = true;
      const target = data.nodes.find((n) => n.id === node.id) || node;
      if (target.x === undefined) return;
      const distance = 160 + radiusOf(target) * 8;
      const camera = graph.camera().position;
      const direction = new THREE.Vector3(camera.x - target.x, camera.y - target.y, camera.z - target.z);
      if (direction.lengthSq() < 1) direction.set(0, 0, 1);
      direction.normalize();
      if (cameraFloor !== null) direction.y = Math.max(direction.y, 0.18); // stay above the water
      direction.normalize().multiplyScalar(distance);
      const position = { x: target.x + direction.x, y: target.y + direction.y, z: target.z + direction.z };
      if (cameraFloor !== null) position.y = Math.max(position.y, cameraFloor);
      graph.cameraPosition(position, { x: target.x, y: target.y, z: target.z }, reducedMotion() ? 0 : 1000);
    },

    /** 'standard' (lit, shiny) or 'lambert' (flat, cheap) sphere materials. */
    setMaterialKind(kind) {
      if (kind === materialKind) return;
      materialKind = kind;
      for (const node of data.nodes) {
        const mesh = meshes.get(node.id);
        if (!mesh) continue;
        mesh.material.dispose();
        mesh.material = makeMaterial(node);
      }
      applyHighlight();
    },

    /** Lowest height the camera may fly to (null for no limit). */
    setCameraFloor(y) {
      cameraFloor = y;
    },

    /** Re-frames the whole graph unless the visitor has already moved the camera. */
    reframe() {
      if (!cameraTouched) graph.zoomToFit(reducedMotion() ? 0 : 600, 60);
    },

    /** Lights only the nodes in `ids` (a Set), or every node when null. Updates materials in place. */
    setHighlight(ids) {
      highlight = ids && ids.size !== data.nodes.length ? ids : null;
      applyHighlight();
      graph.linkColor(graph.linkColor());
    },
  };
}
