/**
 * The instructions pill: shown for a few seconds, then it shrinks into a "!" circle.
 * Hover, keyboard focus or a tap brings the text back.
 */
import { $, isNarrow } from './dom.js';

const SHOW_FOR_MS = 6000;

export function initHelp() {
  const button = $('#instructions');
  if (!button) return;

  const sync = () => {
    const visible = !button.classList.contains('collapsed') || button.classList.contains('open');
    button.setAttribute('aria-expanded', String(visible));
  };
  const collapse = () => {
    button.classList.add('collapsed');
    button.classList.remove('open');
    sync();
  };

  // Phones start as the circle: there is no room for the full line.
  if (isNarrow()) collapse();
  else setTimeout(collapse, SHOW_FOR_MS);

  button.addEventListener('click', () => {
    if (!button.classList.contains('collapsed')) { collapse(); return; }
    button.classList.toggle('open');
    sync();
  });
  button.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && button.classList.contains('open')) {
      button.classList.remove('open');
      sync();
    }
  });
  document.addEventListener('pointerdown', (event) => {
    if (button.classList.contains('open') && !button.contains(event.target)) {
      button.classList.remove('open');
      sync();
    }
  });
}
