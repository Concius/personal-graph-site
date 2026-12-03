/**
 * Music panel backed by the YouTube IFrame Player API.
 * YouTube's rules: the player stays visible (at least 200×200 px) with its own controls,
 * audio is never separated from video, and nothing plays while the panel is closed.
 * The YouTube script loads only when someone opens the panel.
 */
import { $, el, toast } from './dom.js';
import { onSettingsChange, settings } from './settings.js';
import site from '../site.config.js';

const API_URL = 'https://www.youtube.com/iframe_api';

let apiPromise = null;
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { previous?.(); resolve(window.YT); };
    const script = document.createElement('script');
    script.src = API_URL;
    script.async = true;
    script.onerror = () => { apiPromise = null; reject(new Error('YouTube could not be reached')); };
    document.head.append(script);
  });
  return apiPromise;
}

export function initMusic() {
  const section = $('#music');
  const toggle = $('#music-toggle');
  const panel = $('#music-panel');
  const frame = $('#music-frame');
  const trackLabel = $('#music-track');
  const list = $('#music-list');
  const tracks = (site.music?.tracks || []).filter((t) => /^[\w-]{6,}$/.test(t.id || ''));
  const playlistId = /^[\w-]{10,}$/.test(site.music?.playlistId || '') ? site.music.playlistId : '';
  if (!section || (!tracks.length && !playlistId)) return; // nothing configured: stay hidden

  section.hidden = !settings.showMusicPlayer;
  let player = null;
  let index = 0;
  // One video: no previous/next or list, and it loops. A playlist or several videos: full controls.
  const single = tracks.length === 1;
  $('#music-prev').hidden = single;
  $('#music-next').hidden = single;

  const renderList = () => {
    list.replaceChildren(...tracks.map((track, i) => el('li', {}, [
      el('button', {
        type: 'button',
        'aria-current': String(i === index),
        onclick: () => play(i),
        text: track.title || `Track ${i + 1}`,
      }),
    ])));
    list.hidden = tracks.length < 2;
    trackLabel.textContent = tracks.length ? (tracks[index]?.title || '') : 'YouTube playlist';
  };

  const play = (i) => {
    if (!player) return;
    if (tracks.length) {
      index = (i + tracks.length) % tracks.length;
      player.loadVideoById(tracks[index].id);
      renderList();
    }
  };

  const createPlayer = async () => {
    if (player) return;
    try {
      const YT = await loadYouTubeApi();
      const target = el('div');
      frame.replaceChildren(target);
      player = new YT.Player(target, {
        host: 'https://www.youtube-nocookie.com',
        width: '100%',
        height: '100%',
        ...(tracks.length ? { videoId: tracks[index].id } : {}),
        playerVars: {
          playsinline: 1,
          rel: 0,
          origin: location.origin,
          ...(playlistId && !tracks.length ? { listType: 'playlist', list: playlistId } : {}),
          ...(single ? { loop: 1, playlist: tracks[0].id } : {}),
        },
        events: {
          onStateChange: (event) => {
            if (event.data === YT.PlayerState.ENDED && tracks.length > 1) play(index + 1);
          },
          onError: () => toast('That YouTube video cannot be played here.'),
        },
      });
    } catch (error) {
      toast(`${error.message}. Try again later.`);
    }
  };

  const setOpen = (open) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) createPlayer();
    else player?.pauseVideo?.(); // no playback while the player is out of sight
  };

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  section.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) { setOpen(false); toggle.focus(); }
  });
  $('#music-prev').addEventListener('click', () => (tracks.length ? play(index - 1) : player?.previousVideo?.()));
  $('#music-next').addEventListener('click', () => (tracks.length ? play(index + 1) : player?.nextVideo?.()));

  onSettingsChange(() => {
    section.hidden = !settings.showMusicPlayer;
    if (section.hidden) setOpen(false);
  });

  renderList();
}
