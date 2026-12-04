/**
 * Optional "lighting and water" look for the 3D graph: a sky in the theme's colours with a
 * glowing sun, glossy lit spheres, bloom, and animated water below the graph that reflects
 * everything above it. Loaded on demand; disable() puts the plain look back.
 */
import { reducedMotion } from './dom.js';

const SUN_DIRECTION = [-0.38, 0.2, -1];
const WATER_SIZE = 24000;
const SLOW_FPS = 28;

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 topColor;
  uniform vec3 horizonColor;
  uniform vec3 bottomColor;
  uniform vec3 sunColor;
  uniform vec3 sunDirection;
  varying vec3 vDirection;
  void main() {
    vec3 d = normalize(vDirection);
    float h = d.y;
    vec3 color = h > 0.0
      ? mix(horizonColor, topColor, pow(min(h * 1.6, 1.0), 0.7))
      : mix(horizonColor, bottomColor, pow(min(-h * 3.0, 1.0), 0.6));
    float s = max(dot(d, sunDirection), 0.0);
    color += sunColor * (pow(s, 1400.0) * 2.2 + pow(s, 90.0) * 0.28 + pow(s, 10.0) * 0.08);
    gl_FragColor = vec4(color, 1.0);
  }`;

/** A tileable normal map made of a few random waves, so no image file is needed. */
function makeWaterNormals(THREE, size = 256) {
  let seed = 1234567;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const waves = [];
  while (waves.length < 16) {
    const kx = Math.round(random() * 14 - 7);
    const ky = Math.round(random() * 14 - 7);
    if (!kx && !ky) continue;
    waves.push({ kx, ky, amplitude: 1 / Math.hypot(kx, ky) ** 1.2, phase: random() * Math.PI * 2 });
  }
  const data = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let dx = 0;
      let dy = 0;
      for (const w of waves) {
        const c = Math.cos(tau * (w.kx * x / size + w.ky * y / size) + w.phase) * w.amplitude * tau;
        dx += c * w.kx;
        dy += c * w.ky;
      }
      const nx = -dx * 0.012;
      const ny = -dy * 0.012;
      const length = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      data[i] = ((nx / length) * 0.5 + 0.5) * 255;
      data[i + 1] = ((ny / length) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / length) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/**
 * @param {object} graph the object returned by createGraph()
 * @param {object} options
 * @param {{light: string, dark: string, accent: string}} options.colors background colours to match
 * @param {() => void} [options.onSlow] called once if the frame rate stays too low
 */
export async function enableEffects(graph, { colors, onSlow }) {
  const { THREE, instance: fg } = graph;
  const [{ Water }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
    import('three/addons/objects/Water.js'),
    import('three/addons/postprocessing/UnrealBloomPass.js'),
    import('three/addons/postprocessing/OutputPass.js'),
  ]);

  const scene = fg.scene();
  const camera = fg.camera();
  const controls = fg.controls();
  const composer = fg.postProcessingComposer();
  const sunDirection = new THREE.Vector3(...SUN_DIRECTION).normalize();

  // Colours: targets follow the theme, current values ease toward them.
  const palette = { top: new THREE.Color(), horizon: new THREE.Color(), bottom: new THREE.Color(), water: new THREE.Color(), sun: new THREE.Color() };
  const target = { top: new THREE.Color(), horizon: new THREE.Color(), bottom: new THREE.Color(), water: new THREE.Color(), sun: new THREE.Color() };
  const setTargets = ({ light, dark, accent }) => {
    const lightC = new THREE.Color(light);
    const darkC = new THREE.Color(dark);
    const accentC = new THREE.Color(accent);
    target.horizon.copy(lightC).lerp(darkC, 0.12).lerp(accentC, 0.1);
    target.top.copy(lightC).lerp(darkC, 0.58);
    target.bottom.copy(darkC);
    target.water.copy(darkC).lerp(accentC, 0.18).lerp(new THREE.Color('#000000'), 0.25);
    target.sun.set('#fff4dc').lerp(accentC, 0.18);
  };
  setTargets(colors);
  for (const key of Object.keys(palette)) palette[key].copy(target[key]);

  // Sky dome with the sun drawn into it.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(4000, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: palette.top },
        horizonColor: { value: palette.horizon },
        bottomColor: { value: palette.bottom },
        sunColor: { value: palette.sun },
        sunDirection: { value: sunDirection },
      },
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  // Water.
  const waterNormals = makeWaterNormals(THREE);
  const water = new Water(new THREE.PlaneGeometry(WATER_SIZE, WATER_SIZE), {
    textureWidth: 512,
    textureHeight: 512,
    waterNormals,
    sunDirection: sunDirection.clone(),
    sunColor: palette.sun.getHex(),
    waterColor: palette.water.getHex(),
    distortionScale: 2.4,
    fog: true,
  });
  water.rotation.x = -Math.PI / 2;
  water.material.uniforms.size.value = 0.55;
  scene.add(water);

  const previousFog = scene.fog;
  scene.fog = new THREE.Fog(palette.horizon, 1400, 7000);

  // Lights: soft sky/water fill plus a warm sun.
  const previousLights = fg.lights();
  const sun = new THREE.DirectionalLight(palette.sun, 2.4);
  sun.position.copy(sunDirection).multiplyScalar(1000);
  const hemisphere = new THREE.HemisphereLight(palette.horizon, palette.water, 1.4);
  const ambient = new THREE.AmbientLight(0xffffff, 0.35);
  const fill = new THREE.DirectionalLight(0xffffff, 0.6);
  fill.position.set(0.6, 0.4, 1).multiplyScalar(1000);
  fg.lights([ambient, hemisphere, sun, fill]);
  graph.setMaterialKind('standard');

  // Glow: only light brighter than white (the sun, sharp highlights) blooms, not the pale sky.
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.35, 0.3, 1.0);
  const output = new OutputPass();
  composer.addPass(bloom);
  composer.addPass(output);

  // Keep the camera above the water and inside the sky.
  const previousControls = { maxPolarAngle: controls.maxPolarAngle, maxDistance: controls.maxDistance };
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.maxDistance = 2600;

  let waterLevel = null;
  let frame = null;
  let last = performance.now();
  const startedAt = last;
  let frames = 0;
  let slowChecked = false;

  const tick = (now) => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (document.hidden) return;

    // Frame-rate check: 1–5 s after switching on, while the page is visible.
    if (!slowChecked && now - startedAt > 1000) {
      frames++;
      if (now - startedAt > 5000) {
        slowChecked = true;
        const fps = frames / ((now - startedAt - 1000) / 1000);
        if (fps < SLOW_FPS) onSlow?.(fps);
      }
    }

    // Ease colours toward the theme.
    const ease = 1 - Math.exp(-dt * 3);
    for (const key of Object.keys(palette)) palette[key].lerp(target[key], ease);
    water.material.uniforms.waterColor.value.copy(palette.water);
    water.material.uniforms.sunColor.value.copy(palette.sun);
    scene.fog.color.copy(palette.horizon);
    sun.color.copy(palette.sun);
    hemisphere.color.copy(palette.horizon);
    hemisphere.groundColor.copy(palette.water);

    // Water sits a little below the lowest node and stays under the camera.
    const placed = graph.nodes.filter((n) => n.y !== undefined);
    if (placed.length) {
      const lowest = Math.min(...placed.map((n) => n.y - Math.cbrt(n.weight || 1) * 4));
      const wanted = lowest - 70;
      waterLevel = waterLevel === null ? wanted : waterLevel + (wanted - waterLevel) * ease;
      water.position.y = waterLevel;
      graph.setCameraFloor(waterLevel + 25);
    }
    water.position.x = camera.position.x;
    water.position.z = camera.position.z;
    sky.position.copy(camera.position);
    if (!reducedMotion()) water.material.uniforms.time.value += dt * 0.4;
  };
  frame = requestAnimationFrame(tick);

  return {
    setColors(next) {
      setTargets(next);
    },
    disable() {
      cancelAnimationFrame(frame);
      scene.remove(sky, water);
      sky.geometry.dispose();
      sky.material.dispose();
      water.geometry.dispose();
      water.material.uniforms.mirrorSampler.value?.dispose?.();
      water.material.dispose();
      waterNormals.dispose();
      scene.fog = previousFog || null;
      fg.lights(Array.isArray(previousLights) ? previousLights : [
        new THREE.AmbientLight(0xcccccc, Math.PI),
        new THREE.DirectionalLight(0xffffff, 0.6 * Math.PI),
      ]);
      composer.removePass(output);
      composer.removePass(bloom);
      bloom.dispose();
      output.dispose?.();
      controls.maxPolarAngle = previousControls.maxPolarAngle;
      controls.maxDistance = previousControls.maxDistance;
      graph.setMaterialKind('lambert');
      graph.setCameraFloor(null);
    },
  };
}
