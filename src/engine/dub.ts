import { E, getTake, video } from './core';
import { ctx, master } from './audio';
import { audible, tStart } from './takes';
import { getState, toast } from '../store';

/** Проигрывание голосов дубля синхронно с видео (Web Audio, по времени видео). */
let sources: AudioBufferSourceNode[] = [];
let anchor: { c: number; v: number } | null = null;

export function stopDub() {
  for (const s of sources) { try { s.stop(); } catch { /* уже */ } }
  sources = [];
  anchor = null;
}
export const dubSourceCount = () => sources.length;

export function scheduleDub() {
  stopDub();
  const tk = getTake(getState().activeTake);
  if (!tk || video.paused || E.rec) return;
  const now = ctx.currentTime + 0.02, vt = video.currentTime;
  for (const tr of audible(tk)) {
    tr.gain.gain.value = tr.vol;
    const rel = vt - tStart(tr);
    if (rel >= tr.audio!.duration) continue;
    const src = ctx.createBufferSource();
    src.buffer = tr.audio; src.connect(tr.gain);
    if (rel < 0) src.start(now - rel); else src.start(now, rel);
    sources.push(src);
  }
  anchor = { c: now, v: vt };
}

let reschedT: ReturnType<typeof setTimeout> | null = null;
export function reschedSoon() {
  if (reschedT) return;
  reschedT = setTimeout(() => { reschedT = null; if (!video.paused) scheduleDub(); }, 150);
}

video.addEventListener('playing', scheduleDub);
video.addEventListener('seeked', () => { if (!video.paused) scheduleDub(); });
for (const ev of ['pause', 'waiting', 'seeking', 'ended']) video.addEventListener(ev, stopDub);
setInterval(() => {
  if (!anchor || video.paused) return;
  const expect = anchor.v + (ctx.currentTime - anchor.c);
  if (Math.abs(video.currentTime - expect) > 0.12) scheduleDub();
}, 1500);

/* «Свой голос» до раскрытия — без видео, просто послушать. */
let preview: AudioBufferSourceNode | null = null;
export function previewSelf(takeId: string) {
  ctx.resume();
  if (preview) { try { preview.stop(); } catch { /* уже */ } preview = null; return; }
  const tr = getTake(takeId)?.tracks[getState().me.id];
  if (!tr?.audio) return toast('Голос ещё обрабатывается');
  preview = ctx.createBufferSource(); preview.buffer = tr.audio; preview.connect(master);
  preview.onended = () => { preview = null; };
  preview.start();
}
