import { E, getTake, video } from './core';
import { applyGains, ctx } from './audio';
import { broadcast, toHost } from './net';
import { removePatch, storePatch } from './takes';
import { cancelCountdown, countdown, pickMime } from './recorder';
import { stopDub } from './dub';
import { getState, setState, toast } from '../store';
import { fmt, once, sleep, uid } from '../lib/util';

/*
 * Перезапись одной реплики: человек переписывает свой голос только в окне петли [A, B].
 * Видео играет у него одного (друзья не двигаются), за 2 секунды до A слышно контекст,
 * в окне реплики свой старый голос молчит. Новый кусок ложится заплаткой поверх старого.
 */
const PRE = 2, TAIL = 0.4;

export async function punchIn(takeId: string) {
  const s = getState();
  const tk = getTake(takeId), me = s.me.id;
  if (!tk?.tracks[me]) return toast('В этом дубле нет твоего голоса');
  const { a, b } = s.loop;
  if (a == null || b == null || b - a < 0.3) return toast('Сначала отметь реплику петлёй: начало — клавиша [, конец — ]');
  if (E.rec || s.exporting || s.punch || s.countdown) return;
  if (!E.mic || s.mic.muted || !window.MediaRecorder) return toast('Включи микрофон в голосовой панели');
  if (!video.readyState) return toast('Сначала открой видео серии');

  ctx.resume();
  setState({ punch: { takeId, a, b, phase: 'count' }, activeTake: takeId });
  applyGains(); stopDub();
  video.pause(); video.playbackRate = 1;
  const seek = once(video, 'seeked');
  video.currentTime = Math.max(0, a - PRE);
  await Promise.race([seek, sleep(1500)]);
  if (!(await countdown(3, `Перезапись ${fmt(a)} – ${fmt(b)}`)) || !getState().punch) { setState({ punch: null }); return; }

  const mime = pickMime();
  const r = new MediaRecorder(E.mic, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : {});
  const chunks: Blob[] = [];
  r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  setState({ punch: { takeId, a, b, phase: 'rec' } });
  const zero = performance.now();
  r.start(500);
  let startVid = video.currentTime - 0.05;
  video.addEventListener('playing', () => { startVid = video.currentTime - (performance.now() - zero) / 1000; }, { once: true });
  await video.play().catch(() => {});
  await new Promise<void>(res => {
    const iv = setInterval(() => {
      if (!getState().punch || video.currentTime >= b + TAIL || video.ended) { clearInterval(iv); res(); }
    }, 40);
  });
  const cancelled = !getState().punch;
  video.pause();
  r.stop(); await once(r, 'stop');
  setState({ punch: null }); applyGains();
  if (cancelled || !chunks.length) return;

  const data = await new Blob(chunks, { type: r.mimeType || 'audio/webm' }).arrayBuffer();
  const patch = { id: uid(), a, b, start: startVid - getState().lat / 1000, mime: r.mimeType || 'audio/webm', data, at: Date.now() };
  await storePatch(takeId, me, patch);
  if (getState().isHost) broadcast({ type: 'patch', takeId, pid: me, patch }); else toHost({ type: 'patch', takeId, patch });
  toast('Реплика перезаписана. Включи петлю и «Смотреть вместе», чтобы послушать');
}

export function cancelPunch() {
  if (getState().punch?.phase === 'count') cancelCountdown();
  setState({ punch: null }); applyGains();
}

/** Отменить последнюю перезапись своего голоса в дубле. */
export function undoPatch(takeId: string) {
  const me = getState().me.id;
  const tr = getTake(takeId)?.tracks[me];
  const last = tr?.patches[tr.patches.length - 1];
  if (!last) return;
  removePatch(takeId, me, last.id);
  if (getState().isHost) broadcast({ type: 'unpatch', takeId, pid: me, id: last.id }); else toHost({ type: 'unpatch', takeId, id: last.id });
  toast('Последняя перезапись отменена');
}
