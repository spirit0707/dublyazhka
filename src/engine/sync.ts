import { E, dur, video } from './core';
import { ctx } from './audio';
import { broadcast, toHost } from './net';
import { getState } from '../store';

/*
 * Синхронизация: режиссёр — единственный источник правды.
 * Действие сначала срабатывает у нажавшего, затем режиссёр рассылает его ВСЕМ (и нажавшему тоже),
 * а раз в 2 секунды рассылает своё состояние — на паузе тоже.
 */
export type CtlAction = 'play' | 'pause' | 'seek';
export interface CtlMsg { type: 'ctl'; a: CtlAction | 'sync'; t: number | null; from?: string; playing?: boolean }

const busy = () => !!E.rec || !!getState().exporting || !!getState().punch;
const counting = () => !!getState().countdown;

export function ctl(a: CtlAction, t?: number) {
  if (busy()) return;
  ctx?.resume();
  const m: CtlMsg = { type: 'ctl', a, t: t ?? video.currentTime };
  applyCtl(m);
  if (getState().isHost) broadcast({ ...m, from: getState().me.id });
  else { E.pendingCtl = performance.now(); toHost(m); }
}

export function applyCtl(m: CtlMsg, own = false) {
  if (busy()) return;
  const t = typeof m.t === 'number' && isFinite(m.t) ? m.t : null;
  // на дорогу от режиссёра уходит примерно половина пинга: забегаем вперёд на это время
  const lead = m.a === 'play' && !getState().isHost && !own ? (E.rtt || 0) / 2000 : 0;
  const target = t == null ? null : t + lead;
  video.playbackRate = 1;
  // своё же действие, вернувшееся от режиссёра, поправляем только при заметном расхождении
  const tol = own ? 0.5 : m.a === 'seek' ? 0.005 : 0.12;
  if (target != null && video.readyState > 0 && Math.abs(video.currentTime - target) > tol) {
    try { video.currentTime = target; } catch { /* ещё не готово */ }
  }
  if (m.a === 'play') video.play().catch(() => {});
  else if (m.a === 'pause') video.pause();
}

export function applySync(m: CtlMsg) {
  if (busy() || counting() || !video.readyState || typeof m.t !== 'number' || !isFinite(m.t)) return;
  if (E.pendingCtl && performance.now() - E.pendingCtl < 1500) return; // ждём подтверждения своего действия
  if (m.playing) {
    const target = m.t + (E.rtt || 0) / 2000;
    if (video.paused) { try { video.currentTime = target; } catch { /* */ } video.play().catch(() => {}); return; }
    syncCorrect(target - video.currentTime);
  } else {
    if (!video.paused) video.pause();
    video.playbackRate = 1;
    if (Math.abs(video.currentTime - m.t) > 0.15) { try { video.currentTime = m.t; } catch { /* */ } }
  }
}

function syncCorrect(d: number) {
  const ad = Math.abs(d), dubbing = !!getState().activeTake;
  if (ad > 0.8 || (ad > 0.2 && dubbing)) { video.playbackRate = 1; try { video.currentTime += d; } catch { /* */ } return; }
  if (ad < 0.05 || dubbing) { video.playbackRate = 1; return; }
  video.playbackRate = 1 + Math.sign(d) * Math.min(0.08, Math.max(0.02, ad * 0.5));
}

setInterval(() => {
  if (getState().isHost && E.conns.size && video.readyState > 0 && !busy() && !counting())
    broadcast({ type: 'ctl', a: 'sync', t: video.currentTime, playing: !video.paused });
}, 2000);
video.addEventListener('pause', () => { video.playbackRate = 1; });

export function togglePlay() { ctl(video.paused ? 'play' : 'pause'); }
export function jump(d: number) { if (!dur() || busy()) return; ctl('seek', Math.max(0, Math.min(dur() - 0.05, video.currentTime + d))); }
export function frameStep(n: number) {
  if (!dur() || busy()) return;
  if (!video.paused) ctl('pause');
  ctl('seek', Math.max(0, Math.min(dur(), video.currentTime + n / 25)));
}
