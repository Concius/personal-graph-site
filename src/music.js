/**
 * Audio player for the tracks listed in site.config.js (music.tracks).
 * Browsers block sound until the visitor interacts with the page, so with
 * "Play music automatically" on, playback starts on the first click, tap or key press.
 */
import { $, el, isNarrow, toast } from './dom.js';
import { onSettingsChange, settings } from './settings.js';
import site from '../site.config.js';

const STORE = 'graphSiteMusic';
const GESTURES = ['pointerdown', 'pointerup', 'keydown', 'touchend'];

export function validTrack(track) {
  return Boolean(track) && typeof track.src === 'string' && typeof track.title === 'string' &&
    (/^\/music\/[\w.%()-]+$/.test(track.src) || /^https:\/\/[^\s"'<>]+$/.test(track.src));
}

const safeLink = (url) => (/^https:\/\/[^\s"'<>]+$/.test(url || '') ? url : null);

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** A gradient cover made from the title, for tracks without artwork. */
function generatedCover(title) {
  let hash = 0;
  for (const ch of title) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  const a = hash % 360;
  const b = (a + 60 + ((hash >> 8) % 120)) % 360;
  return `linear-gradient(135deg, hsl(${a} 70% 55%), hsl(${b} 65% 35%))`;
}

function loadState() {
  try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; }
}

export function initMusic() {
  const section = $('#music');
  const tracks = (site.music?.tracks || []).filter(validTrack);
  if (!section || !tracks.length) return; // nothing configured: stay hidden

  const panel = $('#music-panel');
  const mini = $('#music-mini');
  const playButton = $('#music-play');
  const seek = $('#music-seek');
  const volume = $('#music-volume');
  const listToggle = $('#music-list-toggle');
  const list = $('#music-list');

  const state = { volume: 0.6, muted: false, index: 0, userPaused: false, minimized: isNarrow(), ...loadState() };
  const save = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        volume: state.volume, muted: state.muted, index: state.index, userPaused: state.userPaused, minimized: state.minimized,
      }));
    } catch { /* private mode */ }
  };

  const audio = new Audio();
  audio.preload = 'none';
  audio.volume = Math.min(1, Math.max(0, Number(state.volume) || 0.6));
  audio.muted = Boolean(state.muted);
  let index = Math.min(Math.max(0, Number(state.index) || 0), tracks.length - 1);
  let seeking = false;
  let errorsInARow = 0;

  const setFill = (input) => input.style.setProperty('--fill', `${(input.value / input.max) * 100}%`);

  function render() {
    const track = tracks[index];
    $('#music-title').textContent = track.title;
    $('#music-artist').textContent = track.artist || '';
    const cover = $('#music-cover');
    if (track.cover && /^\/music\/[\w.%()-]+\.(jpe?g|png|webp|avif)$/i.test(track.cover)) {
      cover.replaceChildren(el('img', { src: track.cover, alt: '' }));
      cover.style.background = '';
    } else {
      cover.replaceChildren();
      cover.style.background = generatedCover(track.title);
    }
    list.replaceChildren(...tracks.map((t, i) => el('li', {}, [
      el('button', { type: 'button', 'aria-current': String(i === index), onclick: () => select(i, true) }, [
        el('span', { text: t.title }),
        t.artist ? el('span', { className: 'artist', text: `· ${t.artist}` }) : null,
      ]),
    ])));
    listToggle.hidden = tracks.length < 2;
    listToggle.textContent = `${list.hidden ? 'Show' : 'Hide'} tracks (${tracks.length})`;
    $('#music-prev').hidden = tracks.length < 2;
    $('#music-next').hidden = tracks.length < 2;

    // Credit line: Creative Commons licences require it.
    const credit = $('#music-credit');
    credit.replaceChildren(`“${track.title}”${track.artist ? ` by ${track.artist}` : ''}`);
    if (track.license) {
      const licenseUrl = safeLink(track.licenseUrl);
      credit.append(' · ', licenseUrl ? el('a', { href: licenseUrl, target: '_blank', rel: 'noopener noreferrer', text: track.license }) : track.license);
    }
    const source = safeLink(track.sourceUrl);
    if (source) credit.append(' · ', el('a', { href: source, target: '_blank', rel: 'noopener noreferrer', text: 'source' }));

    if ('mediaSession' in navigator && 'MediaMetadata' in window) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist || site.name,
        album: site.name,
        ...(track.cover ? { artwork: [{ src: track.cover }] } : {}),
      });
    }
  }

  function renderPlayState() {
    const playing = !audio.paused;
    section.classList.toggle('playing', playing);
    section.classList.toggle('muted', audio.muted || audio.volume === 0);
    playButton.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    const mute = $('#music-mute');
    mute.setAttribute('aria-pressed', String(audio.muted));
    mute.setAttribute('aria-label', audio.muted ? 'Unmute' : 'Mute');
    mini.setAttribute('aria-label', playing ? `Show music player, playing “${tracks[index].title}”` : 'Show music player');
  }

  function select(i, autoplay) {
    index = (i + tracks.length) % tracks.length;
    state.index = index;
    save();
    audio.src = tracks[index].src;
    render();
    seek.value = 0;
    setFill(seek);
    $('#music-time').textContent = '0:00';
    if (autoplay) play();
  }

  function play() {
    if (!audio.src) audio.src = tracks[index].src;
    return audio.play().then(() => {
      state.userPaused = false;
      save();
      disarmGesture();
    }).catch((error) => {
      if (error.name === 'NotAllowedError') armGesture(); // the browser wants a click first
      else if (error.name !== 'AbortError') console.warn('[music]', error);
    });
  }

  // Autoplay: wait for the first interaction anywhere on the page.
  let armed = false;
  const onGesture = (event) => {
    if (event.target.closest?.('#music')) { disarmGesture(); return; } // the player's own buttons decide
    if (event.type === 'keydown' && ['Escape', 'Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
    if (settings.autoplayMusic && settings.showMusicPlayer && !state.userPaused && audio.paused) play();
    else disarmGesture();
  };
  function armGesture() {
    if (armed) return;
    armed = true;
    for (const type of GESTURES) document.addEventListener(type, onGesture, { capture: true });
  }
  function disarmGesture() {
    if (!armed) return;
    armed = false;
    for (const type of GESTURES) document.removeEventListener(type, onGesture, { capture: true });
  }

  function setMinimized(minimized, { focus = true } = {}) {
    state.minimized = minimized;
    save();
    panel.hidden = minimized;
    mini.hidden = !minimized;
    mini.setAttribute('aria-expanded', String(!minimized));
    if (focus) (minimized ? mini : playButton).focus({ preventScroll: true });
  }

  // Controls.
  playButton.addEventListener('click', () => {
    if (audio.paused) play();
    else { audio.pause(); state.userPaused = true; save(); }
  });
  $('#music-prev').addEventListener('click', () => {
    if (audio.currentTime > 3) audio.currentTime = 0;
    else select(index - 1, !audio.paused);
  });
  $('#music-next').addEventListener('click', () => select(index + 1, !audio.paused));
  $('#music-mute').addEventListener('click', () => {
    audio.muted = !audio.muted;
    state.muted = audio.muted;
    save();
  });
  volume.addEventListener('input', () => {
    audio.volume = volume.value / 100;
    if (audio.volume > 0 && audio.muted) audio.muted = false;
    state.volume = audio.volume;
    state.muted = audio.muted;
    setFill(volume);
    save();
  });
  seek.addEventListener('input', () => {
    seeking = true;
    if (Number.isFinite(audio.duration)) $('#music-time').textContent = formatTime((seek.value / 1000) * audio.duration);
    setFill(seek);
  });
  seek.addEventListener('change', () => {
    if (Number.isFinite(audio.duration)) audio.currentTime = (seek.value / 1000) * audio.duration;
    seeking = false;
  });
  listToggle.addEventListener('click', () => {
    list.hidden = !list.hidden;
    listToggle.setAttribute('aria-expanded', String(!list.hidden));
    listToggle.textContent = `${list.hidden ? 'Show' : 'Hide'} tracks (${tracks.length})`;
  });
  $('#music-hide').addEventListener('click', () => setMinimized(true));
  mini.addEventListener('click', () => setMinimized(false));
  panel.addEventListener('keydown', (event) => { if (event.key === 'Escape') setMinimized(true); });

  // Audio events.
  audio.addEventListener('play', renderPlayState);
  audio.addEventListener('pause', renderPlayState);
  audio.addEventListener('volumechange', renderPlayState);
  audio.addEventListener('playing', () => { errorsInARow = 0; });
  audio.addEventListener('loadedmetadata', () => { $('#music-duration').textContent = formatTime(audio.duration); });
  audio.addEventListener('timeupdate', () => {
    if (seeking || !Number.isFinite(audio.duration)) return;
    seek.value = Math.round((audio.currentTime / audio.duration) * 1000);
    setFill(seek);
    const now = formatTime(audio.currentTime);
    $('#music-time').textContent = now;
    seek.setAttribute('aria-valuetext', `${now} of ${formatTime(audio.duration)}`);
  });
  audio.addEventListener('ended', () => {
    if (tracks.length === 1) { audio.currentTime = 0; play(); } else select(index + 1, true);
  });
  audio.addEventListener('error', () => {
    if (!audio.getAttribute('src')) return;
    toast(`“${tracks[index].title}” could not be played.`);
    errorsInARow++;
    if (tracks.length > 1 && errorsInARow < tracks.length) select(index + 1, !state.userPaused);
  });

  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', () => play());
    navigator.mediaSession.setActionHandler('pause', () => { audio.pause(); state.userPaused = true; save(); });
    if (tracks.length > 1) {
      navigator.mediaSession.setActionHandler('previoustrack', () => select(index - 1, true));
      navigator.mediaSession.setActionHandler('nexttrack', () => select(index + 1, true));
    }
  }

  onSettingsChange(() => {
    section.hidden = !settings.showMusicPlayer;
    if (section.hidden && !audio.paused) audio.pause();
  });

  // Start.
  volume.value = Math.round(audio.volume * 100);
  setFill(volume);
  setFill(seek);
  section.hidden = !settings.showMusicPlayer;
  setMinimized(Boolean(state.minimized), { focus: false });
  audio.src = tracks[index].src;
  render();
  renderPlayState();
  if (settings.autoplayMusic && settings.showMusicPlayer && !state.userPaused) play();
}
