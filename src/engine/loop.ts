import { E, dur, video } from './core';
import { broadcast, toHost } from './net';
import { getState, setState, toast, type Loop } from '../store';

/* Петля сцены A–B: общая для комнаты, удобно репетировать реплику по кругу. */
const round = (t: number) => Math.round(t * 100) / 100;

export function applyLoop(loop: Loop) {
  let { a, b } = loop;
  if (a != null && b != null && a > b) [a, b] = [b, a];
  const ok = a != null && b != null && b - a > 0.2;
  setState({ loop: { a, b, on: ok && loop.on } });
}

export function setLoop(patch: Partial<Loop>) {
  applyLoop({ ...getState().loop, ...patch });
  const msg = { type: 'loop', loop: getState().loop };
  if (getState().isHost) broadcast(msg); else toHost(msg);
}

export function markA() {
  if (!dur()) return;
  const { b } = getState().loop;
  const a = round(video.currentTime);
  // отметили начало за концом — конец сбрасываем
  setLoop(b != null && a >= b ? { a, b: null, on: false } : { a });
}
export function markB() {
  if (!dur()) return;
  const { a } = getState().loop;
  const b = round(video.currentTime);
  if (a == null) return toast('Сначала отметь начало реплики — клавиша [');
  if (b - a <= 0.2) return toast('Конец должен быть позже начала');
  setLoop({ b, on: true });
}
export function toggleLoop() {
  const { a, b, on } = getState().loop;
  if (a == null || b == null) return toast('Отметь начало и конец: клавиши [ и ] или кнопки в петле');
  setLoop({ on: !on });
}
export function clearLoop() { setLoop({ a: null, b: null, on: false }); }

export const hasLoop = () => { const { a, b } = getState().loop; return a != null && b != null && b - a > 0.2; };

/* По кругу: дойдя до конца, каждый прыгает в начало сам — синхронизация режиссёра поправит остальное. */
setInterval(() => {
  const s = getState(), { a, b, on } = s.loop;
  if (!on || a == null || b == null || video.paused || E.rec || s.punch || s.exporting || s.countdown) return;
  if (video.currentTime >= b) { try { video.currentTime = a; } catch { /* */ } }
}, 40);
