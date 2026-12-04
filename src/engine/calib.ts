import { E } from './core';
import { ctx } from './audio';
import { pickMime } from './recorder';
import { getState, setState, type LatSrc } from '../store';
import { lsGet, lsSet, once, sleep } from '../lib/util';

/* Задержка наушников: на эту величину голос сдвигается раньше при записи. */
function autoLat() {
  const out = (ctx?.outputLatency || 0) + (ctx?.baseLatency || 0);
  const inp = (E.mic?.getAudioTracks()[0]?.getSettings?.() as MediaTrackSettings & { latency?: number })?.latency || 0;
  return Math.max(0, Math.round(((out + inp) * 1000) / 5) * 5);
}
export function setLat(v: number, src: LatSrc) {
  const lat = Math.max(0, Math.min(500, Math.round(v)));
  setState({ lat, latSrc: src });
  if (src !== 'auto') lsSet('dz-lat', { v: lat, src });
}
export function initLat() {
  const saved = lsGet<{ v: number; src: LatSrc } | null>('dz-lat', null);
  if (saved && isFinite(saved.v)) setLat(saved.v, saved.src); else setLat(autoLat(), 'auto');
}

/** 8 щелчков, человек говорит «та» в такт с третьего; onBeat подсвечивает точки. */
export async function runCalib(onBeat: (i: number) => void): Promise<number | null> {
  if (!E.mic) throw new Error('микрофон не включён');
  if (getState().mic.muted) throw new Error('включи микрофон в голосовой панели');
  await ctx.resume();
  const N = 8, gap = 0.7, lead = 0.8, mime = pickMime();
  const r = new MediaRecorder(E.mic, mime ? { mimeType: mime } : {}), chunks: Blob[] = [];
  r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  const zero = performance.now(); r.start();
  const c0 = ctx.currentTime, p0 = performance.now(), exp: number[] = [];
  for (let i = 0; i < N; i++) {
    const t = c0 + lead + i * gap, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = i < 2 ? 660 : 1000;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.6, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.09);
    const pt = p0 + (t - c0) * 1000;
    exp.push(pt - zero);
    setTimeout(() => onBeat(i), pt - performance.now());
  }
  await sleep((lead + N * gap + 0.7) * 1000);
  r.stop(); await once(r, 'stop');
  const buf = await ctx.decodeAudioData(await new Blob(chunks, { type: r.mimeType }).arrayBuffer());
  return analyzeCalib(buf, exp.slice(2));
}

export function analyzeCalib(buf: AudioBuffer, exp: number[]): number | null {
  const d = buf.getChannelData(0), sr = buf.sampleRate, win = Math.max(1, Math.round(sr * 0.005)), env: number[] = [];
  for (let i = 0; i + win <= d.length; i += win) { let q = 0; for (let j = i; j < i + win; j++) q += d[j] * d[j]; env.push(Math.sqrt(q / win)); }
  const sorted = [...env].sort((a, b) => a - b);
  const noise = sorted[Math.floor(sorted.length * 0.2)] || 0, peak = sorted[sorted.length - 1] || 0;
  const th = Math.max(noise * 5, peak * 0.25, 0.005);
  const on: number[] = [];
  let quiet = 999;
  env.forEach((v, k) => { if (v >= th) { if (quiet >= 30) on.push(k * 5); quiet = 0; } else quiet++; });
  const diffs: number[] = [];
  for (const e of exp) { const o = on.find(x => x >= e - 200 && x <= e + 600); if (o != null) diffs.push(o - e); }
  if (diffs.length < 4) return null;
  diffs.sort((a, b) => a - b);
  return Math.max(0, diffs[Math.floor(diffs.length / 2)]);
}
