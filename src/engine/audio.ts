import { E, video } from './core';
import { getState, setState, toast } from '../store';
import { lsSet } from '../lib/util';

/**
 * Граф звука:
 *   видео ─ origGain ─┐
 *   озвучка ─ dubBus ─┴─ master ─ колонки   (master же уходит в экспорт видео)
 *   живые голоса друзей играют обычные <audio> (см. live.ts) — так работает подавление эха; в экспорт не попадают
 */
export let ctx: AudioContext;
export let master: GainNode, origGain: GainNode, dubBus: GainNode;
/** Кто ещё обновляет громкость вместе с applyGains (живые голоса). */
export const gainHooks: (() => void)[] = [];
let micAnalyser: AnalyserNode | null = null;
let micSource: MediaStreamAudioSourceNode | null = null;

export function initAudio() {
  if (ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext!;
  ctx = new AC();
  master = ctx.createGain(); master.connect(ctx.destination);
  origGain = ctx.createGain(); origGain.connect(master);
  dubBus = ctx.createGain(); dubBus.connect(master);
  ctx.createMediaElementSource(video).connect(origGain);
  ctx.resume();
  applyGains();
}

export function applyGains() {
  if (!ctx) return;
  const s = getState();
  origGain.gain.value = s.volume * (s.activeTake && !E.rec ? s.origUnder : 1);
  dubBus.gain.value = s.dubVol;
  for (const f of gainHooks) f();
}

export function saveAudioPrefs() {
  const s = getState();
  lsSet('dz-audio', { volume: s.volume, origUnder: s.origUnder, dubVol: s.dubVol, friendsVol: s.friendsVol, peerVol: s.peerVol });
}

const framed = (() => { try { return window.top !== window.self; } catch { return true; } })();

function micWhy(e: { name?: string; message?: string } | null): string {
  const n = e?.name || '', msg = String(e?.message || '');
  if (n === 'insecure') return 'Браузер не даёт микрофон на этой странице. Открой сайт по ссылке https:// в Chrome, Edge или Safari.';
  if (framed) return 'Приложение открыто внутри окна предпросмотра, а там микрофон заблокирован. Открой сайт в обычной вкладке браузера.';
  if (n === 'NotAllowedError' || n === 'PermissionDeniedError') {
    if (/system/i.test(msg)) return 'Микрофон запрещён для браузера в настройках системы. Windows: Параметры → Конфиденциальность → Микрофон. macOS: Системные настройки → Конфиденциальность → Микрофон → включи браузер. Потом перезапусти браузер.';
    return 'Браузер запретил микрофон для этой страницы. Нажми на значок замка или микрофона в адресной строке, выбери «Разрешить» и нажми «Включить микрофон».';
  }
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError') return 'Браузер не видит ни одного микрофона. Проверь, что он подключён и выбран в настройках звука системы.';
  if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return 'Микрофон занят другой программой или драйвер его не отдаёт. Закрой Discord, Zoom, Telegram или OBS и попробуй снова.';
  if (n === 'OverconstrainedError') return 'Выбранный микрофон пропал. Выбери другой в настройках голоса.';
  return 'Не получилось включить микрофон (' + (n || 'ошибка') + (msg ? ': ' + msg : '') + ').';
}

/** Включает микрофон. deviceId — конкретное устройство из настроек голоса. */
export async function getMic(deviceId?: string): Promise<boolean> {
  const want = deviceId ?? getState().mic.deviceId;
  let stream: MediaStream | null = null;
  let err: { name?: string; message?: string } | null = null;
  if (!navigator.mediaDevices?.getUserMedia) err = { name: 'insecure' };
  else {
    const base = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: want ? { ...base, deviceId: { exact: want } } : base }); }
    catch (e) {
      err = e as Error;
      if ((e as Error).name !== 'NotAllowedError') {
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); err = null; } catch (e2) { err = e2 as Error; }
      }
    }
  }
  if (!stream) {
    console.warn('mic', err);
    setState(s => ({ mic: { ...s.mic, ok: false, error: micWhy(err) } }));
    toast('Микрофон не включился — причина написана над экраном');
    return false;
  }
  // старый поток (если меняем устройство) больше не нужен
  E.mic?.getTracks().forEach(t => t.stop());
  E.liveStream?.getTracks().forEach(t => t.stop());
  micSource?.disconnect();

  const muted = getState().mic.muted;
  E.mic = stream;
  E.mic.getAudioTracks().forEach(t => (t.enabled = !muted));
  E.liveStream = new MediaStream(stream.getAudioTracks().map(t => t.clone()));
  E.liveStream.getAudioTracks().forEach(t => (t.enabled = !muted));
  if (!micAnalyser) { micAnalyser = ctx.createAnalyser(); micAnalyser.fftSize = 512; }
  micSource = ctx.createMediaStreamSource(stream);
  micSource.connect(micAnalyser);
  const usedId = stream.getAudioTracks()[0]?.getSettings?.().deviceId || want || '';
  setState(s => ({ mic: { ...s.mic, ok: true, error: '', deviceId: usedId } }));
  listMics();
  return true;
}

export async function listMics() {
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    const devices = all.filter(d => d.kind === 'audioinput' && d.deviceId).map((d, i) => ({ id: d.deviceId, label: d.label || 'Микрофон ' + (i + 1) }));
    setState(s => ({ mic: { ...s.mic, devices } }));
  } catch { /* старые браузеры */ }
}

/** Выключить или включить свой микрофон — как в Discord: тебя не слышат вживую и ты не пишешься в дубль. */
export function setMicMuted(muted: boolean) {
  E.mic?.getAudioTracks().forEach(t => (t.enabled = !muted));
  E.liveStream?.getAudioTracks().forEach(t => (t.enabled = !muted));
  setState(s => ({ mic: { ...s.mic, muted } }));
}

const meterBuf = new Uint8Array(512);
export function rms(an: AnalyserNode | null): number {
  if (!an) return 0;
  an.getByteTimeDomainData(meterBuf);
  let sum = 0;
  for (const x of meterBuf) sum += (x - 128) ** 2;
  return Math.sqrt(sum / meterBuf.length);
}
export const micLevel = () => (getState().mic.muted ? 0 : rms(micAnalyser));
