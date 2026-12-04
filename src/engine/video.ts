import { E, video } from './core';
import { myStatus } from './net';
import { getState, setState, toast } from '../store';

export function loadVideoFile(f: File | undefined) {
  if (!f) return;
  if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
  E.videoFile = f;
  setState(s => ({ video: { ...s.video, name: f.name } }));
  video.src = URL.createObjectURL(f);
}

video.addEventListener('loadedmetadata', () => {
  const name = getState().video.name;
  setState({ video: { loaded: true, name, duration: video.duration } });
  myStatus({ hasVideo: true, dur: video.duration, file: name });
});
video.addEventListener('error', () => { if (video.src) toast('Браузер не открыл этот файл. Попробуй MP4 (H.264) или WebM.'); });

export function registerPlayer(el: HTMLElement | null) { E.playerEl = el; }

export function toggleFullscreen() {
  const el = E.playerEl;
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
  } else if (el && (el.requestFullscreen || el.webkitRequestFullscreen)) {
    const r = (el.requestFullscreen || el.webkitRequestFullscreen)!.call(el);
    if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => {});
  } else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
}
