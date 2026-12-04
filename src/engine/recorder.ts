import { E, getTake, video, type Rec, type Take } from './core';
import { applyGains, ctx } from './audio';
import { broadcast, myStatus, toHost } from './net';
import { addTake, publishTakes, removeTake, removeTrack, storeTrack } from './takes';
import { saveTake } from './storage';
import { stopDub } from './dub';
import { getState, setState, toast } from '../store';
import { uid } from '../lib/util';

/* ---------- отсчёт 3-2-1 ---------- */
let countToken = 0;
export function countdown(n: number, label: string): Promise<boolean> {
  const token = ++countToken;
  return new Promise(res => {
    let i = n;
    const tick = () => {
      if (token !== countToken) return res(false);
      if (i === 0) { setState({ countdown: null }); return res(true); }
      setState({ countdown: { label, n: i-- } });
      setTimeout(tick, 1000);
    };
    tick();
  });
}
export function cancelCountdown() { countToken++; setState({ countdown: null }); }

export function pickMime() {
  return ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
    .find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
}

/* ---------- режиссёр: начать и закончить дубль ---------- */
export function startTake() {
  const s = getState();
  if (!s.isHost || E.rec || s.punch) return;
  // есть петля — пишем ровно её: за 2 секунды до начала (чтобы войти в сцену) и стоп сразу после конца
  const { a, b } = s.loop;
  const byLoop = a != null && b != null && b - a > 0.3;
  const t0 = byLoop ? Math.max(0, a - 2) : video.currentTime || 0;
  const tk = { id: uid(), n: Math.max(0, ...E.takes.map(t => t.n)) + 1, t0, mode: s.mode, revealed: s.mode === 'live' };
  addTake(tk);
  broadcast({ type: 'take', take: tk });
  beginRecording(getTake(tk.id));
  const rec = current();
  if (byLoop && rec) rec.end = b + 0.5;
}
// дубль по петле: режиссёр сам останавливает запись у всех в конце петли
setInterval(() => {
  const r = E.rec;
  if (r?.end != null && r.played && getState().isHost && video.currentTime >= r.end) stopTake();
}, 50);
export function stopTake() {
  if (!getState().isHost) return;
  broadcast({ type: 'stop' });
  stopRecording();
}

/** Текущая запись (функция, чтобы TypeScript не «запоминал» значение через await). */
const current = (): Rec | null => E.rec;

function setRec(rec: Rec | null) {
  E.rec = rec;
  setState({ recTakeId: rec?.take.id ?? null, recPlayedAt: rec?.played ? rec.playPerf : null });
  applyGains();
}

export async function beginRecording(tk: Take | undefined) {
  if (!tk || E.rec) return;
  ctx?.resume();
  setState({ activeTake: null });
  stopDub();
  video.pause();
  if (video.readyState > 0) try { video.currentTime = tk.t0; } catch { /* */ }
  const st = getState();
  if (!E.mic || !window.MediaRecorder || st.mic.muted) {
    toast(st.mic.muted ? 'У тебя выключен микрофон — этот дубль пройдёт без тебя' : 'Без микрофона этот дубль пройдёт без тебя');
    const rec: Rec = { take: tk, dummy: true, chunks: [], zero: 0, startVid: 0, played: false, playPerf: 0 };
    setRec(rec);
    if ((await countdown(3, 'Дубль ' + tk.n + ' через')) && current() === rec) {
      rec.played = true; rec.playPerf = performance.now(); setState({ recPlayedAt: rec.playPerf });
      video.play().catch(() => {});
    }
    return;
  }
  const mime = pickMime();
  const r = new MediaRecorder(E.mic, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : {});
  const rec: Rec = { take: tk, dummy: false, r, chunks: [], zero: 0, startVid: 0, played: false, playPerf: 0 };
  r.ondataavailable = e => { if (e.data.size) rec.chunks.push(e.data); };
  r.onstop = () => finishRecording(rec);
  video.playbackRate = 1;
  setRec(rec);
  rec.zero = performance.now(); r.start(1000);
  myStatus({ rec: 'rec' });
  const go = await countdown(3, 'Дубль ' + tk.n + ' · запись через');
  if (!go || current() !== rec) return;
  rec.played = true; rec.playPerf = performance.now();
  rec.startVid = tk.t0 - (rec.playPerf - rec.zero) / 1000;
  setState({ recPlayedAt: rec.playPerf });
  video.addEventListener('playing', () => {
    if (current() === rec) { rec.playPerf = performance.now(); rec.startVid = video.currentTime - (rec.playPerf - rec.zero) / 1000; }
  }, { once: true });
  video.play().catch(() => {});
}

export function stopRecording() {
  const rec = E.rec;
  if (!rec) return;
  setRec(null);
  cancelCountdown();
  video.pause();
  if (!rec.dummy && rec.r && rec.r.state !== 'inactive') rec.r.stop();
  publishTakes();
}

async function finishRecording(rec: Rec) {
  if (!rec.played || !rec.chunks.length) { myStatus({ rec: 'idle' }); return; }
  myStatus({ rec: 'sending' });
  const blob = new Blob(rec.chunks, { type: rec.r?.mimeType || 'audio/webm' });
  const buf = await blob.arrayBuffer();
  const s = getState();
  const t = { takeId: rec.take.id, name: s.me.name, start: rec.startVid - s.lat / 1000, mime: blob.type, data: buf };
  storeTrack(rec.take.id, s.me.id, t);
  if (s.isHost) broadcast({ type: 'track', peerId: s.me.id, ...t }); else toHost({ type: 'track', ...t });
  myStatus({ rec: 'sent' });
}

/* ---------- раскрытие и просмотр ---------- */
export async function doReveal(id: string) {
  const tk = getTake(id);
  if (!tk) return;
  tk.revealed = true; saveTake(tk); publishTakes();
  await doWatch(id, 'Раскрываем дубль ' + tk.n + '…');
}

export async function doWatch(id: string, label?: string) {
  const tk = getTake(id);
  if (!tk || E.rec || getState().exporting) return;
  ctx?.resume();
  setState({ activeTake: id, selTake: id });
  stopDub(); applyGains();
  video.pause();
  if (video.readyState > 0) try { video.currentTime = Math.max(0, tk.t0); } catch { /* */ }
  if (await countdown(3, label || 'Смотрим дубль ' + tk.n)) video.play().catch(() => {});
}

export function revealTake(id: string) {
  if (!getState().isHost) return;
  broadcast({ type: 'reveal', id });
  doReveal(id);
}
export function watchTake(id: string) {
  if (getState().isHost) { broadcast({ type: 'watch', id }); doWatch(id); }
  else toHost({ type: 'watch', id });
}
export function deleteTake(id: string) {
  if (!getState().isHost) return;
  const n = getTake(id)?.n;
  broadcast({ type: 'deltake', id });
  removeTake(id);
  toast('Дубль ' + n + ' удалён');
}
export function removeMine(id: string) {
  const s = getState(), n = getTake(id)?.n;
  removeTrack(id, s.me.id);
  if (s.isHost) broadcast({ type: 'deltrack', takeId: id, peerId: s.me.id }); else toHost({ type: 'deltrack', takeId: id });
  toast('Твой голос убран из дубля ' + n);
}
export function dubOff() { setState({ activeTake: null }); stopDub(); applyGains(); }
