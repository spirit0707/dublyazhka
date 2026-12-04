import { E, getTake, video, type PackedPatch, type PackedTake, type PackedTrack, type Patch, type Take, type Track } from './core';
import { ctx, dubBus } from './audio';
import { broadcast, toHost } from './net';
import { saveTake, unsaveTake } from './storage';
import { reschedSoon, scheduleDub, stopDub } from './dub';
import { applyGains } from './audio';
import { getState, setState, toast, type TakeView } from '../store';
import { clamp, toArrayBuffer } from '../lib/util';
import { isFx } from './fx';

export const canHear = (tk: Take, pid: string) => tk.revealed || pid === getState().me.id;
/** Общий сдвиг голоса (свой «Сдвиг» + «Сдвиг всех голосов»), секунды. */
export const voiceOffset = (tr: Track) => (tr.nudge + (getTake(tr.tk)?.shift || 0)) / 1000;
export const tStart = (tr: Track) => tr.start + voiceOffset(tr);
/** Где голос заканчивается с учётом заплаток. */
export const tEnd = (tr: Track) => Math.max(tStart(tr) + (tr.audio?.duration || 0), ...tr.patches.map(p => p.b + voiceOffset(tr)));
export const audible = (tk: Take) =>
  Object.entries(tk.tracks).filter(([pid, t]) => t.audio && !t.mute && canHear(tk, pid)).map(([, t]) => t);

/** Передать React-у снимок дублей (без буферов). */
export function publishTakes() {
  const takes: TakeView[] = E.takes.map(tk => ({
    id: tk.id, n: tk.n, t0: tk.t0, mode: tk.mode, revealed: tk.revealed, shift: tk.shift,
    tracks: Object.entries(tk.tracks).map(([pid, t]) => ({
      pid, name: t.name, vol: t.vol, mute: t.mute, nudge: t.nudge, fx: t.fx, ready: !!t.audio, failed: t.failed,
      start: t.start, duration: t.audio?.duration || 0, mime: t.mime,
      patches: t.patches.map(p => ({ id: p.id, a: p.a, b: p.b })),
    })),
  }));
  setState({ takes });
}

export function addTake(meta: PackedTake) {
  const ex = getTake(meta.id);
  if (ex) {
    if (meta.revealed && !ex.revealed) { ex.revealed = true; publishTakes(); saveTake(ex); }
    return;
  }
  E.takes.push({ id: String(meta.id), n: +meta.n || 1, t0: +meta.t0 || 0, mode: meta.mode === 'blind' ? 'blind' : 'live', revealed: !!meta.revealed, shift: +(meta.shift || 0), tracks: {} });
  E.takes.sort((a, b) => a.n - b.n);
  publishTakes();
}

export async function storeTrack(takeId: string, pid: string, t: Partial<PackedTrack> & { data: unknown }) {
  const tk = getTake(takeId);
  if (!tk || tk.tracks[pid]) return;
  const buf = await toArrayBuffer(t.data);
  if (!buf || tk.tracks[pid]) return;
  const gain = ctx.createGain(); gain.connect(dubBus);
  const tr: Track = {
    name: String(t.name || '?').slice(0, 24), start: +(t.start ?? 0) || 0, mime: String(t.mime || 'audio/webm'), buf,
    audio: null, failed: false, vol: isFinite(t.vol as number) ? +(t.vol as number) : 1, mute: !!t.mute, nudge: +(t.nudge || 0), fx: isFx(t.fx) ? t.fx : 'none', gain, tk: takeId, patches: [],
  };
  gain.gain.value = tr.vol;
  tk.tracks[pid] = tr;
  publishTakes();
  saveTake(tk);
  try { tr.audio = await ctx.decodeAudioData(buf.slice(0)); }
  catch (e) { console.warn(e); tr.failed = true; toast('Не удалось разобрать голос ' + tr.name); }
  publishTakes();
  for (const p of t.patches || []) await storePatch(takeId, pid, p);
  if (getState().activeTake === takeId && !video.paused) scheduleDub();
}

/* ---------- заплатки (перезапись реплики) ---------- */
export async function storePatch(takeId: string, pid: string, p: Partial<PackedPatch> & { data: unknown }) {
  const tr = getTake(takeId)?.tracks[pid];
  if (!tr || !p.id || tr.patches.some(x => x.id === p.id)) return;
  const buf = await toArrayBuffer(p.data);
  if (!buf || tr.patches.some(x => x.id === p.id)) return;
  const patch: Patch = { id: String(p.id), a: +(p.a ?? 0), b: +(p.b ?? 0), start: +(p.start ?? 0), mime: String(p.mime || 'audio/webm'), buf, audio: null, at: +(p.at || Date.now()) };
  try { patch.audio = await ctx.decodeAudioData(buf.slice(0)); }
  catch (e) { console.warn(e); toast('Не удалось разобрать перезаписанный кусок'); return; }
  if (tr.patches.some(x => x.id === patch.id)) return;
  tr.patches.push(patch);
  tr.patches.sort((x, y) => x.at - y.at);
  const tk = getTake(takeId)!;
  saveTake(tk);
  publishTakes();
  if (getState().activeTake === takeId && !video.paused) reschedSoon();
}
export function removePatch(takeId: string, pid: string, id: string) {
  const tk = getTake(takeId), tr = tk?.tracks[pid];
  if (!tk || !tr) return;
  const before = tr.patches.length;
  tr.patches = tr.patches.filter(p => p.id !== id);
  if (tr.patches.length === before) return;
  saveTake(tk);
  publishTakes();
  if (getState().activeTake === takeId && !video.paused) reschedSoon();
}
const packPatch = (p: Patch): PackedPatch => ({ id: p.id, a: p.a, b: p.b, start: p.start, mime: p.mime, data: p.buf, at: p.at });

export function removeTake(id: string) {
  const tk = getTake(id);
  if (!tk || E.rec?.take.id === id) return;
  for (const t of Object.values(tk.tracks)) { try { t.gain.disconnect(); } catch { /* уже */ } }
  E.takes = E.takes.filter(t => t.id !== id);
  unsaveTake(id);
  const s = getState();
  if (s.activeTake === id) { setState({ activeTake: null }); stopDub(); applyGains(); }
  if (s.selTake === id) setState({ selTake: null });
  publishTakes();
}

export function removeTrack(id: string, pid: string) {
  const tk = getTake(id), tr = tk?.tracks[pid];
  if (!tk || !tr) return;
  try { tr.gain.disconnect(); } catch { /* уже */ }
  delete tk.tracks[pid];
  saveTake(tk);
  if (getState().activeTake === id && !video.paused) scheduleDub();
  publishTakes();
}

export function packTake(tk: Take): PackedTake {
  return {
    id: tk.id, n: tk.n, t0: tk.t0, mode: tk.mode, revealed: tk.revealed, shift: tk.shift || 0,
    tracks: Object.fromEntries(Object.entries(tk.tracks).map(([pid, t]) => [pid, { name: t.name, start: t.start, mime: t.mime, data: t.buf, vol: t.vol, mute: t.mute, nudge: t.nudge, fx: t.fx, patches: t.patches.map(packPatch) }])),
  };
}

/* ---------- общие настройки микшера ---------- */
export type MixKey = 'vol' | 'mute' | 'nudge' | 'shift' | 'fx';
export interface MixMsg { takeId: string; pid: string; k: MixKey; v: number | boolean | string }

export function applyMix(m: MixMsg): boolean {
  const tk = getTake(m.takeId);
  if (!tk) return false;
  const ms = (v: unknown) => clamp(Math.round(+(v as number) || 0), -2000, 2000);
  if (m.k === 'shift') tk.shift = ms(m.v);
  else {
    const tr = tk.tracks[m.pid];
    if (!tr) return false;
    if (m.k === 'vol') { tr.vol = clamp(+(m.v as number) || 0, 0, 2); tr.gain.gain.value = tr.vol; }
    else if (m.k === 'nudge') tr.nudge = ms(m.v);
    else if (m.k === 'mute') tr.mute = !!m.v;
    else if (m.k === 'fx') { if (!isFx(m.v)) return false; tr.fx = m.v; }
    else return false;
  }
  if (m.k !== 'vol' && getState().activeTake === tk.id && !video.paused) reschedSoon();
  saveTake(tk);
  publishTakes();
  return true;
}

const mixSendT: Record<string, ReturnType<typeof setTimeout>> = {};
export function setMix(m: MixMsg, final: boolean) {
  applyMix(m);
  const key = m.takeId + '|' + m.pid + '|' + m.k;
  const send = () => { const msg = { type: 'mix', ...m }; if (getState().isHost) broadcast(msg); else toHost(msg); };
  clearTimeout(mixSendT[key]);
  if (final) send(); else mixSendT[key] = setTimeout(send, 120);
}

/** Слить дубли, пришедшие от другого участника, из сохранения или из файла проекта. */
export function mergeTakes(list: unknown, from: string | null) {
  if (!Array.isArray(list)) return;
  for (const tk of list as PackedTake[]) {
    if (!tk || typeof tk.id !== 'string') continue;
    const had = getTake(tk.id), wasRevealed = had?.revealed;
    addTake(tk);
    const cur = getTake(tk.id);
    if (!cur) continue;
    if (!had || (cur.revealed && !wasRevealed))
      broadcast({ type: 'addtake', take: { id: cur.id, n: cur.n, t0: cur.t0, mode: cur.mode, revealed: cur.revealed, shift: cur.shift } }, from);
    for (const [pid, t] of Object.entries(tk.tracks || {})) {
      const have = cur.tracks[pid];
      if (have) {
        // голос уже есть — докинуть заплатки, которых у нас не было
        for (const p of t.patches || []) {
          if (have.patches.some(x => x.id === p.id)) continue;
          storePatch(cur.id, pid, p);
          broadcast({ type: 'patch', takeId: cur.id, pid, patch: p }, from);
        }
        continue;
      }
      storeTrack(cur.id, pid, t);
      broadcast({ type: 'track', takeId: cur.id, peerId: pid, name: t.name, start: t.start, mime: t.mime, data: t.data, vol: t.vol, mute: t.mute, nudge: t.nudge, fx: t.fx, patches: t.patches }, from);
    }
  }
}
