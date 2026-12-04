/**
 * Background gradient and cluster label.
 * "Clusters" uses each cluster's own gradient; every other theme sets the gradient
 * and the active cluster only tints it.
 */
import { $, hexToRgba, safeColor } from './dom.js';

export const THEMES = {
  clusters: { name: 'Clusters' },
  amber: { name: 'Amber', bgLight: '#fef3c7', bgDark: '#1c1917' },
  ocean: { name: 'Ocean', bgLight: '#a5f3fc', bgDark: '#0c1929' },
  forest: { name: 'Forest', bgLight: '#bbf7d0', bgDark: '#0a1f0d' },
  sunset: { name: 'Sunset', bgLight: '#fecaca', bgDark: '#2d1b1b' },
  midnight: { name: 'Midnight', bgLight: '#c4b5fd', bgDark: '#0f0a1f' },
  mono: { name: 'Mono', bgLight: '#d4d4d4', bgDark: '#0a0a0a' },
};

const state = { theme: 'clusters', cluster: null, clusters: {} };
const listeners = new Set();

/** Calls back with {light, dark, accent} whenever the background changes. */
export function onBackgroundChange(callback) {
  listeners.add(callback);
}

/** The colours currently behind the graph. */
export function currentBackground() {
  const cluster = state.clusters[state.cluster];
  const theme = THEMES[state.theme];
  return state.theme === 'clusters'
    ? { light: safeColor(cluster?.bgLight, '#fef3c7'), dark: safeColor(cluster?.bgDark, '#1c1917'), accent: safeColor(cluster?.color, '#f59e0b') }
    : { light: theme.bgLight, dark: theme.bgDark, accent: safeColor(cluster?.color, '#f59e0b') };
}

export function setClusters(clusters) {
  state.clusters = clusters || {};
  render();
}

export function setTheme(theme) {
  state.theme = THEMES[theme] ? theme : 'clusters';
  render();
}

export function setActiveCluster(key) {
  if (key && state.clusters[key]) state.cluster = key;
  render();
}

export function themePreview(key) {
  const theme = THEMES[key];
  if (key === 'clusters') {
    const colors = Object.values(state.clusters).slice(0, 4).map((c) => safeColor(c.color));
    return colors.length > 1 ? `linear-gradient(to right, ${colors.join(', ')})` : 'linear-gradient(to right, #f59e0b, #10b981, #818cf8)';
  }
  return `linear-gradient(to bottom, ${theme.bgLight}, ${theme.bgDark})`;
}

function render() {
  const cluster = state.clusters[state.cluster];
  const bg = $('#gradient-bg');
  if (bg) {
    if (state.theme === 'clusters') {
      const light = safeColor(cluster?.bgLight, '#fef3c7');
      const dark = safeColor(cluster?.bgDark, '#1c1917');
      bg.style.background = `linear-gradient(to bottom, ${light} 0%, ${dark} 100%)`;
    } else {
      const theme = THEMES[state.theme];
      const tint = cluster ? `radial-gradient(ellipse at 50% 0%, ${hexToRgba(cluster.color, 0.45)} 0%, transparent 65%), ` : '';
      bg.style.background = `${tint}linear-gradient(to bottom, ${theme.bgLight} 0%, ${theme.bgDark} 100%)`;
    }
  }
  const colors = currentBackground();
  for (const listener of listeners) listener(colors);
  const indicator = $('#cluster-indicator');
  if (indicator && cluster) {
    indicator.querySelector('.name').textContent = cluster.name;
    indicator.querySelector('.dot').style.background = safeColor(cluster.color);
  }
}
