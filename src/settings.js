/** Visitor preferences (kept in localStorage) and the settings dialog. */
import { $, el } from './dom.js';
import { THEMES, setTheme, themePreview } from './background.js';
import site from '../site.config.js';

const KEY = 'graphSiteSettings';
const DEFAULTS = {
  theme: 'clusters',
  showMinimap: true,
  showMusicPlayer: true,
  showInstructions: true,
  showClusterIndicator: true,
  openInTabs: true,
  autoplayMusic: site.music?.autoplay !== false,
  effects: 'auto', // 'auto' | 'on' | 'off'
};

/** Lighting and water default to on for desktops and off for phones, tablets and data-saver mode. */
export function effectsByDefault() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const narrow = matchMedia('(max-width: 700px)').matches;
  const saveData = navigator.connection?.saveData === true;
  const cores = navigator.hardwareConcurrency || 8;
  return !coarse && !narrow && !saveData && cores >= 4;
}

export function effectsOn() {
  return settings.effects === 'on' || (settings.effects === 'auto' && effectsByDefault());
}

export const settings = { ...DEFAULTS };
const listeners = new Set();

export function onSettingsChange(callback) {
  listeners.add(callback);
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (saved.theme === 'default') saved.theme = 'clusters'; // older versions called it "default"
    for (const key of Object.keys(DEFAULTS)) {
      if (typeof saved[key] === typeof DEFAULTS[key]) settings[key] = saved[key];
    }
    if (!['auto', 'on', 'off'].includes(settings.effects)) settings.effects = 'auto';
    if (!THEMES[settings.theme]) settings.theme = DEFAULTS.theme;
  } catch { /* storage unavailable or corrupted: keep defaults */ }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}

function apply() {
  const show = (id, visible) => { const node = document.getElementById(id); if (node) node.style.display = visible ? '' : 'none'; };
  show('minimap-container', settings.showMinimap);
  show('instructions', settings.showInstructions);
  show('cluster-indicator', settings.showClusterIndicator);
  document.querySelectorAll('.toggle-switch[data-setting]').forEach((toggle) => {
    const key = toggle.dataset.setting;
    toggle.setAttribute('aria-checked', String(key === 'effects' ? effectsOn() : Boolean(settings[key])));
  });
  document.querySelectorAll('.theme-option').forEach((option) => {
    option.setAttribute('aria-pressed', String(option.dataset.theme === settings.theme));
  });
  setTheme(settings.theme);
  for (const listener of listeners) listener(settings);
}

/** Changes one setting from code (for example when effects turn themselves off). */
export function setSetting(key, value) {
  settings[key] = value;
  save();
  apply();
}

export function refreshThemePreviews() {
  document.querySelectorAll('.theme-option').forEach((option) => {
    option.querySelector('.theme-preview').style.background = themePreview(option.dataset.theme);
  });
}

export function initSettings() {
  load();

  const panel = $('#settings-panel');
  const overlay = $('#settings-overlay');
  const openButton = $('#settings-btn');
  const grid = $('#theme-grid');

  grid.replaceChildren(...Object.entries(THEMES).map(([key, theme]) => el('button', {
    type: 'button',
    className: 'theme-option',
    dataset: { theme: key },
    'aria-pressed': String(key === settings.theme),
    onclick: () => { settings.theme = key; save(); apply(); },
  }, [
    el('span', { className: 'theme-preview', 'aria-hidden': 'true', style: { display: 'block', background: themePreview(key) } }),
    el('span', { className: 'theme-name', text: theme.name }),
  ])));

  document.querySelectorAll('.toggle-switch[data-setting]').forEach((toggle) => {
    toggle.addEventListener('click', () => {
      const key = toggle.dataset.setting;
      if (toggle.getAttribute('aria-disabled') === 'true') return;
      if (key === 'effects') settings.effects = effectsOn() ? 'off' : 'on';
      else settings[key] = !settings[key];
      save();
      apply();
    });
  });

  let returnFocus = null;
  const open = () => {
    returnFocus = document.activeElement;
    panel.hidden = false;
    overlay.hidden = false;
    panel.querySelector('.theme-option[aria-pressed="true"]')?.focus();
  };
  const close = () => {
    panel.hidden = true;
    overlay.hidden = true;
    (returnFocus || openButton).focus?.();
  };

  openButton.addEventListener('click', open);
  panel.querySelector('.settings-close').addEventListener('click', close);
  overlay.addEventListener('click', close);
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
    if (event.key === 'Tab') {
      // Keep focus inside the dialog while it is open.
      const focusable = [...panel.querySelectorAll('button')].filter((b) => b.offsetParent !== null);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });

  apply();
}
