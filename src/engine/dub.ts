import { E, getTake, video, type Take, type Track } from './core';
import { ctx, master } from './audio';
import { audible, voiceOffset } from './takes';
import { getState, toast } from '../store';
import { buildFx, type FxChain } from './fx';

/*
 * Проигрывание голосов дубля синхронно с видео (Web Audio, по времени видео).
 * Голос — это слои: оригинальная запись и заплатки поверх неё. Каждая заплатка звучит
 * только в своём окне [a, b], а всё, что под ней, приглушается с коротким кроссфейдом.
 */
type Span = [number, number];
const FADE = 0.015;

function subtract(base: Span, cuts: Span[]): Span[] {
  let out: Span[] = [base];
  for (const [c0, c1] of cuts) {
    const next: Span[] = [];
    for (const [s, e] of out) {
      if (c1 <= s || c0 >= e) { next.push([s, e]); continue; }
      if (c0 > s) next.push([s, c0]);
      if (c1 < e) next.push([c1, e]);
    }
    out = next;
  }
  return out.filter(([s, e]) => e - s > 0.001);
}

interface Layer { buf: AudioBuffer; start: number; spans: Span[] }

/** Слои голоса в «времени видео». extraMute — окно, где голос молчит (идёт перезапись). */
export function voiceLayers(tr: Track, extraMute?: Span): Layer[] {
  const off = voiceOffset(tr);
  const patches = tr.patches.filter(p => p.audio);
  const win = patches.map(p => [p.a + off, p.b + off] as Span);
  const mute = extraMute ? [[extraMute[0] + off, extraMute[1] + off] as Span] : [];
  const layers: Layer[] = [];
  if (tr.audio) layers.push({ buf: tr.audio, start: tr.start + off, spans: subtract([-1e9, 1e9], [...win, ...mute]) });
  patches.forEach((p, i) => layers.push({ buf: p.audio!, start: p.start + off, spans: subtract(win[i], [...win.slice(i + 1), ...mute]) }));
  return layers.filter(l => l.spans.length);
}

/** Запланировать голос: now — время контекста, соответствующее моменту видео vt. */
export function scheduleVoice(ac: BaseAudioContext, tr: Track, dest: AudioNode, now: number, vt: number, out: AudioBufferSourceNode[], extraMute?: Span) {
  const at = (v: number) => Math.max(now, now + (v - vt));
  for (const l of voiceLayers(tr, extraMute)) {
    const rel = vt - l.start;
    if (rel >= l.buf.duration) continue;
    const g = ac.createGain();
    const inside = l.spans.some(([s, e]) => vt >= s && vt < e);
    g.gain.setValueAtTime(inside ? 1 : 0, now);
    for (const [s, e] of l.spans) {
      if (e <= vt) continue;
      const fade = Math.min(FADE, (e - s) / 3);
      if (s > vt) { g.gain.setValueAtTime(0, at(s - fade)); g.gain.linearRampToValueAtTime(1, at(s)); }
      if (e < 1e8) { g.gain.setValueAtTime(1, at(e - fade)); g.gain.linearRampToValueAtTime(0, at(e)); }
    }
    const src = ac.createBufferSource();
    src.buffer = l.buf;
    src.connect(g).connect(dest);
    if (rel < 0) src.start(now - rel); else src.start(now, rel);
    out.push(src);
  }
}

let sources: AudioBufferSourceNode[] = [];
let chains: FxChain[] = [];
let anchor: { c: number; v: number } | null = null;

export function stopDub() {
  for (const s of sources) { try { s.stop(); } catch { /* уже */ } }
  for (const c of chains) { c.stop(); try { c.input.disconnect(); } catch { /* уже */ } }
  sources = []; chains = [];
  anchor = null;
}
export const dubSourceCount = () => sources.length;

/** Во время перезаписи свой старый голос молчит в окне реплики. */
function punchMute(tk: Take, pid: string): Span | undefined {
  const p = getState().punch;
  return p && p.takeId === tk.id && pid === getState().me.id ? [p.a, p.b] : undefined;
}

export function scheduleDub() {
  stopDub();
  const tk = getTake(getState().activeTake);
  if (!tk || video.paused || E.rec) return;
  const now = ctx.currentTime + 0.02, vt = video.currentTime;
  for (const [pid, tr] of Object.entries(tk.tracks)) {
    if (!audible(tk).includes(tr)) continue;
    tr.gain.gain.value = tr.vol;
    const fx = buildFx(ctx, tr.fx, tr.gain);
    chains.push(fx);
    scheduleVoice(ctx, tr, fx.input, now, vt, sources, punchMute(tk, pid));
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

/* «Свой голос» до раскрытия — без видео, просто послушать (с заплатками). */
let preview: AudioBufferSourceNode[] = [];
let previewFx: FxChain | null = null;
export function previewSelf(takeId: string) {
  ctx.resume();
  previewFx?.stop(); previewFx = null;
  if (preview.length) { preview.forEach(s => { try { s.stop(); } catch { /* */ } }); preview = []; return; }
  preview = [];
  const tr = getTake(takeId)?.tracks[getState().me.id];
  if (!tr?.audio) return toast('Голос ещё обрабатывается');
  const begin = tr.start + voiceOffset(tr);
  previewFx = buildFx(ctx, tr.fx, master);
  scheduleVoice(ctx, tr, previewFx.input, ctx.currentTime + 0.05, begin, preview);
  const mine = preview;
  let left = mine.length;
  mine.forEach(s => s.addEventListener('ended', () => { if (--left <= 0 && preview === mine) preview = []; }));
}
