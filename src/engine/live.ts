import type { MediaConnection } from 'peerjs';
import { E } from './core';
import { ctx, gainHooks, micLevel, rms, saveAudioPrefs, setMicMuted, applyGains, getMic, initAudio } from './audio';
import { myStatus } from './net';
import { getState, setState, toast, type Person } from '../store';

/* Живой звук в режиме «Вместе»: каждый с каждым напрямую.
   Голос друга играет обычный <audio> — так браузер учитывает его в подавлении эха и не «зажимает» звук.
   Web Audio здесь только слушает уровень для индикатора речи и ничего не воспроизводит. */
interface Remote { el: HTMLAudioElement; src: MediaStreamAudioSourceNode; an: AnalyserNode }
const remotes = new Map<string, Remote>();

const nameOf = (pid: string) => getState().roster.find(p => p.id === pid)?.name || pid;

function shouldCall(o: Person) {
  const a = !!E.liveStream, b = o.mic !== false;
  if (a && b) return getState().me.id < o.id;
  return a && !b;
}

export function syncCalls() {
  if (!E.peer) return;
  const s = getState();
  const others = s.mode === 'live' ? s.roster.filter(p => p.id !== s.me.id) : [];
  const ids = others.map(p => p.id);
  for (const [id, c] of E.calls) if (!ids.includes(id)) { c.close(); dropRemote(id); E.calls.delete(id); }
  for (const o of others) if (!E.calls.has(o.id) && shouldCall(o)) setupCall(E.peer.call(o.id, E.liveStream!));
}

export function setupCall(c: MediaConnection | undefined) {
  if (!c) return;
  E.calls.set(c.peer, c);
  c.on('stream', st => route(c.peer, st));
  const end = () => { if (E.calls.get(c.peer) === c) { E.calls.delete(c.peer); dropRemote(c.peer); } };
  c.on('close', end);
  c.on('error', end);
}

function route(pid: string, stream: MediaStream) {
  dropRemote(pid);
  const el = new Audio();
  el.autoplay = true; el.srcObject = stream;
  // индикатор речи: анализатор без выхода в колонки
  const src = ctx.createMediaStreamSource(stream);
  const an = ctx.createAnalyser(); an.fftSize = 512;
  src.connect(an);
  remotes.set(pid, { el, src, an });
  applyPeerVolumes();
  el.play().catch(() => {});
}

export function dropRemote(pid: string) {
  const r = remotes.get(pid);
  if (!r) return;
  try { r.src.disconnect(); } catch { /* уже */ }
  r.el.pause(); r.el.srcObject = null;
  remotes.delete(pid);
}

/** Громкость каждого друга × «Голоса друзей»; «Заглушить всех» и заглушённые друзья — без звука. Максимум 100%. */
export function applyPeerVolumes() {
  const s = getState();
  for (const [pid, r] of remotes) {
    const name = nameOf(pid);
    r.el.muted = s.deafened || !!s.peerMuted[name];
    r.el.volume = Math.max(0, Math.min(1, (s.peerVol[name] ?? 1) * s.friendsVol));
  }
}
gainHooks.push(applyPeerVolumes);

export const remoteGains = () => [...remotes].map(([pid, r]) => [pid, r.el.muted ? 0 : +r.el.volume.toFixed(2)] as const);

export function resetCalls() {
  for (const [id, c] of E.calls) { c.close(); dropRemote(id); }
  E.calls.clear();
  syncCalls();
}

/* ---------- действия голосовой панели ---------- */
let mutedByDeafen = false;
export function toggleMute() {
  mutedByDeafen = false;
  const muted = !getState().mic.muted;
  setMicMuted(muted);
  myStatus({ micMuted: muted });
}
export function toggleDeafen() {
  const deafened = !getState().deafened;
  setState({ deafened });
  applyGains();
  // как в Discord: заглушил всех — и сам выключился; вернул звук — микрофон тоже вернулся
  if (deafened && !getState().mic.muted) { toggleMute(); mutedByDeafen = true; }
  else if (!deafened && mutedByDeafen) { mutedByDeafen = false; if (getState().mic.muted) toggleMute(); }
}
export function setPeerVolume(name: string, v: number) {
  setState(s => ({ peerVol: { ...s.peerVol, [name]: v } }));
  applyPeerVolumes(); saveAudioPrefs();
}
export function togglePeerMute(name: string) {
  setState(s => ({ peerMuted: { ...s.peerMuted, [name]: !s.peerMuted[name] } }));
  applyPeerVolumes();
}
export async function switchMic(deviceId: string) {
  if (await getMic(deviceId)) {
    try { localStorage.setItem('dz-mic', JSON.stringify(deviceId)); } catch { /* */ }
    myStatus({ mic: true });
    resetCalls();
    toast('Микрофон переключён');
  }
}

export async function retryMic() {
  initAudio(); ctx.resume();
  if (!(await getMic())) return;
  toast('Микрофон работает');
  myStatus({ mic: true });
  resetCalls();
}

/* ---------- кто сейчас говорит ---------- */
const hold: Record<string, number> = {};
setInterval(() => {
  const s = getState();
  if (s.screen !== 'studio') return;
  const now = performance.now();
  const levels: Record<string, number> = { [s.me.id]: micLevel() };
  for (const [pid, r] of remotes) levels[pid] = rms(r.an);
  const next: Record<string, boolean> = {};
  let changed = false;
  for (const [id, lv] of Object.entries(levels)) {
    if (lv > 4) hold[id] = now + 350;
    next[id] = (hold[id] || 0) > now;
    if (next[id] !== !!s.speaking[id]) changed = true;
  }
  for (const id of Object.keys(s.speaking)) if (!(id in next) && s.speaking[id]) changed = true;
  if (changed) setState({ speaking: next });
}, 120);
