import Peer, { type DataConnection } from 'peerjs';
import { E } from './core';
import { MAX_NET, OWN_SERVER, PREFIX, netDelay, peerOptions } from '../config';
import { getState, setState, toast, type Mode, type Person } from '../store';
import { lsGet, lsSet, newCode, uid } from '../lib/util';
import { getMic, initAudio } from './audio';
import { addTake, applyMix, mergeTakes, packTake, publishTakes, removeTake, removeTrack, storeTrack, type MixMsg } from './takes';
import { applyCtl, applySync, type CtlMsg } from './sync';
import { beginRecording, doReveal, doWatch, stopRecording } from './recorder';
import { setupCall, syncCalls } from './live';
import { restoreSaved, touchRoom } from './storage';
import { initLat } from './calib';
import { video } from './core';
import { applyLoop } from './loop';
import { removePatch, storePatch } from './takes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Msg = { type: string; [k: string]: any };

const NET_ERR = ['server-error', 'socket-error', 'socket-closed', 'network', 'browser-incompatible'];
const isNetErr = (t: string) => NET_ERR.includes(t) && t !== 'browser-incompatible';
const hostBusy = () => !!E.rec || !!getState().exporting || !!getState().punch;

/* ---------- отправка ---------- */
export function broadcast(m: object, except?: string | null) {
  for (const [id, c] of E.conns) if (id !== except && c.open) { try { c.send(m); } catch (e) { console.warn(e); } }
}
export function toHost(m: object) { if (E.hostConn?.open) E.hostConn.send(m); }

export function myStatus(patch: Partial<Person>) {
  Object.assign(E.myState, patch);
  if (getState().isHost) hostUpsert(getState().me.id, patch);
  else toHost({ type: 'status', ...patch });
}

function hostUpsert(id: string, patch: Partial<Person>) {
  const roster = [...getState().roster];
  const i = roster.findIndex(p => p.id === id);
  if (i < 0) roster.push({ id, name: '', ...patch }); else roster[i] = { ...roster[i], ...patch };
  setState({ roster });
  broadcast({ type: 'roster', roster });
  syncCalls();
}
function hostDrop(id: string) {
  E.conns.delete(id);
  const p = getState().roster.find(x => x.id === id);
  if (!p) return;
  const roster = getState().roster.filter(x => x.id !== id);
  setState({ roster });
  toast(p.name + ' вышел(а)');
  broadcast({ type: 'roster', roster });
  syncCalls();
}

/* ---------- лобби ---------- */
function lobbyErr(msg: string, reclaim?: string) {
  setState(s => ({ lobbyError: msg, lobbyBusy: false, reclaimCode: reclaim ?? s.reclaimCode }));
}
const lobbyNote = (msg: string) => setState({ lobbyError: msg });
function netErrText(err: { type?: string }) {
  if (err?.type === 'browser-incompatible') return 'Этот браузер не умеет звонки WebRTC. Открой сайт в Chrome, Edge или Safari.';
  return 'Не получилось достучаться до сервера соединений (' + (err?.type || 'ошибка') + '). Обычно помогает: обновить страницу; выключить или включить VPN; переключиться с мобильного интернета на Wi-Fi или наоборот.';
}
function retryNote(n: number) {
  lobbyNote((OWN_SERVER ? 'Сервер соединений просыпается, это бывает до минуты' : 'Связь не с первого раза') + `, пробую ещё раз (${n} из ${MAX_NET})…`);
}

export type LobbyAction = 'create' | 'join' | 'reclaim' | 'open';
/** Кнопки лобби: проверить имя, включить звук и микрофон, затем создать или войти. */
export async function lobbyGo(kind: LobbyAction, code = '') {
  const s = getState();
  const name = s.me.name.trim();
  if (!name) return lobbyErr('Сначала напиши имя: так тебя увидят друзья.');
  if (kind !== 'create' && !/^[A-Z]{5}$/.test(code)) return lobbyErr('Код комнаты — пять латинских букв.');
  lsSet('dz-name-v2', name); lsSet('dz-role-v2', s.me.role.trim());
  setState({ lobbyBusy: true, lobbyError: '', me: { ...s.me, name, role: s.me.role.trim() } });
  initAudio();
  await getMic();
  if (kind === 'create') startHost(newCode(), {});
  else if (kind === 'reclaim') startHost(code, { reclaim: true });
  else joinRoom(code, 0, { orHost: kind === 'open' });
}

/* ---------- режиссёр ---------- */
interface HostOpts { reclaim?: boolean; fromClient?: boolean }
export function startHost(code: string, o: HostOpts, tries = 0, netTries = 0) {
  const peer = new Peer(PREFIX + code, peerOptions);
  peer.on('open', id => {
    E.peer = peer; E.hostConn = null;
    setState(s => ({ isHost: true, code, me: { ...s.me, id }, waiting: false, lobbyError: '' }));
    enterStudio();
    if (o.reclaim) toast('Ты режиссёр комнаты ' + code + '. Друзья подключатся сами, их дубли вернутся');
  });
  peer.on('error', err => {
    if (E.peer === peer) { console.warn(err); return; }
    peer.destroy();
    if (err.type === 'unavailable-id') {
      if (o.fromClient) { toast('Режиссёр уже есть, подключаюсь к нему'); clientRejoin(); return; }
      if (o.reclaim && tries < 18) {
        const msg = `Код ${code} ещё занят прошлым подключением, жду, пока сервер его отпустит… (${tries + 1})`;
        lobbyNote(msg); setState({ waitText: msg });
        setTimeout(() => startHost(code, o, tries + 1, netTries), 5000); return;
      }
      if (!o.reclaim && tries < 5) { startHost(newCode(), o, tries + 1, netTries); return; }
      return lobbyErr('Комната с кодом ' + code + ' сейчас занята. Если ты был(а) в ней режиссёром, подожди минуту и попробуй снова.');
    }
    if (isNetErr(err.type) && netTries < MAX_NET) {
      retryNote(netTries + 1);
      setTimeout(() => startHost(code, o, tries, netTries + 1), netDelay(netTries)); return;
    }
    if (o.fromClient) { toast('Не вышло стать режиссёром, жду дальше'); clientRejoin(); return; }
    lobbyErr(NET_ERR.includes(err.type) ? netErrText(err) : 'Не получилось создать комнату: ' + (err.type || err.message));
  });
  peer.on('connection', conn => {
    const drop = () => { if (E.conns.get(conn.peer) === conn) hostDrop(conn.peer); };
    conn.on('data', m => hostOnData(conn, m as Msg));
    conn.on('close', drop);
    conn.on('error', drop);
    conn.on('open', () => watchConn(conn, drop));
    E.conns.set(conn.peer, conn);
  });
  commonPeer(peer);
}

/* ---------- участник ---------- */
function wireHostConn(conn: DataConnection) {
  const lost = () => { if (E.hostConn === conn) hostLost(); };
  conn.on('data', m => clientOnData(m as Msg));
  conn.on('close', lost);
  watchConn(conn, lost);
}
function sayHello(conn: DataConnection, rejoin: boolean) {
  const s = getState();
  conn.send({ type: 'hello', name: s.me.name, role: s.me.role, mic: !!E.mic, micMuted: s.mic.muted, rejoin });
  if (rejoin) {
    const st: Partial<Person> = {};
    for (const k of ['hasVideo', 'dur', 'file', 'ping', 'relay'] as const) if (k in E.myState) (st as Record<string, unknown>)[k] = E.myState[k];
    conn.send({ type: 'status', ...st, rec: 'idle' });
    if (E.takes.length) conn.send({ type: 'takes', takes: E.takes.map(packTake) });
  }
}

export function joinRoom(code: string, netTries = 0, o: { orHost?: boolean } = {}) {
  const peer = new Peer(PREFIX + code + '-' + uid() + uid(), peerOptions);
  let opened = false;
  peer.on('open', id => {
    opened = true; E.peer = peer;
    setState(s => ({ code, me: { ...s.me, id } }));
    connectToHost(peer, code, 1);
  });
  peer.on('error', err => {
    if (getState().waiting || E.entered) { console.warn(err); return; }
    if (err.type === 'peer-unavailable') {
      peer.destroy(); E.peer = null; E.hostConn = null;
      if (o.orHost) { lobbyNote('Комнаты сейчас нет — открываю её заново, ты режиссёр…'); startHost(code, { reclaim: true }); return; }
      if (lsGet('dz-hosted', '') === code) return lobbyErr('Комнаты сейчас нет: похоже, у тебя как у режиссёра вылетела страница. Нажми «Вернуться режиссёром» — друзья подключатся сами.', code);
      return lobbyErr('Комнаты с таким кодом нет. Проверь код или попроси режиссёра вернуться в комнату.');
    }
    if (isNetErr(err.type) && !opened && netTries < MAX_NET) {
      peer.destroy(); retryNote(netTries + 1);
      setTimeout(() => joinRoom(code, netTries + 1, o), netDelay(netTries)); return;
    }
    peer.destroy(); E.peer = null; E.hostConn = null;
    lobbyErr(NET_ERR.includes(err.type) ? netErrText(err) : 'Ошибка связи: ' + (err.type || err.message));
  });
  commonPeer(peer);
}

/** Прямое соединение иногда не складывается с первого раза (особенно с мобильного) — пробуем заново сами. */
function connectToHost(peer: Peer, code: string, n: number) {
  const MAX = 6, WAIT = n < 3 ? 7000 : 10000;
  if (peer.destroyed || E.entered) return;
  lobbyNote(n === 1 ? 'Сервер на связи, соединяюсь с режиссёром…' : `Прямое соединение не сложилось, пробую другой путь (${n} из ${MAX})…`);
  const conn = peer.connect(PREFIX + code, { reliable: true });
  E.hostConn = conn;
  const to = setTimeout(() => {
    if (conn.open || E.hostConn !== conn || E.entered) return;
    try { conn.close(); } catch { /* */ }
    if (n < MAX) { connectToHost(peer, code, n + 1); return; }
    lobbyErr('Сервер на связи, но прямое соединение с режиссёром так и не сложилось. Так бывает на мобильном интернете и с VPN: попробуй Wi-Fi, выключи VPN или попроси режиссёра переподключиться.');
    peer.destroy(); E.peer = null; E.hostConn = null;
  }, WAIT);
  conn.on('open', () => {
    if (E.hostConn !== conn || E.entered) { try { conn.close(); } catch { /* */ } return; }
    clearTimeout(to);
    setState({ lobbyError: '' });
    wireHostConn(conn); sayHello(conn, false); enterStudio();
  });
}

/* ---------- режиссёр пропал: ждём и переподключаемся сами ---------- */
function hostLost() {
  if (getState().isHost || getState().waiting) return;
  E.hostConn = null;
  setState({ waiting: true, waitText: 'Режиссёр отключился. Ждём его: когда он снова откроет комнату, всё подхватится само, дубли не пропадут.' });
  stopRecording(); video.pause();
  reconnectLoop();
}
let reconnT: ReturnType<typeof setTimeout> | undefined;
function reconnectLoop() {
  clearTimeout(reconnT);
  const s = getState();
  if (!s.waiting || s.isHost) return;
  if (!E.peer || E.peer.destroyed) { clientRejoin(); return; }
  if (E.peer.disconnected) { try { E.peer.reconnect(); } catch { /* */ } reconnT = setTimeout(reconnectLoop, 3000); return; }
  const conn = E.peer.connect(PREFIX + s.code, { reliable: true });
  let ok = false;
  conn.on('open', () => {
    if (!getState().waiting || getState().isHost) { conn.close(); return; }
    ok = true; E.hostConn = conn;
    setState({ waiting: false });
    wireHostConn(conn); sayHello(conn, true);
    toast('Снова на связи с режиссёром');
  });
  reconnT = setTimeout(() => { if (!ok) { try { conn.close(); } catch { /* */ } reconnectLoop(); } }, 4000);
}
function clientRejoin() {
  setState({ isHost: false, waiting: true });
  const peer = new Peer(PREFIX + getState().code + '-' + uid() + uid(), peerOptions);
  peer.on('open', id => { E.peer = peer; setState(s => ({ me: { ...s.me, id } })); reconnectLoop(); });
  peer.on('error', err => {
    if (err.type !== 'peer-unavailable') console.warn(err);
    if (E.peer !== peer && NET_ERR.includes(err.type)) { try { peer.destroy(); } catch { /* */ } setTimeout(clientRejoin, 4000); }
  });
  commonPeer(peer);
}
/** Режиссёр не вернулся — забрать роль себе. */
export function becomeHost() {
  if (getState().isHost) return;
  clearTimeout(reconnT);
  for (const c of E.calls.values()) c.close();
  E.calls.clear();
  try { E.peer?.destroy(); } catch { /* */ }
  E.peer = null; E.hostConn = null; E.conns = new Map();
  setState({ waiting: true, roster: [], waitText: 'Пробую стать режиссёром…' });
  startHost(getState().code, { reclaim: true, fromClient: true });
}

function commonPeer(peer: Peer) {
  peer.on('disconnected', () => {
    setTimeout(() => { if (E.peer === peer && !peer.destroyed && peer.disconnected) { try { peer.reconnect(); } catch { /* */ } } }, 1000);
  });
  peer.on('call', call => {
    if (getState().mode !== 'live') { call.close(); return; }
    call.answer(E.liveStream || undefined); setupCall(call);
  });
}
function watchConn(conn: DataConnection, onDead: () => void) {
  let bad = 0;
  const iv = setInterval(() => {
    const st = conn.peerConnection ? conn.peerConnection.iceConnectionState : 'closed';
    bad = ['disconnected', 'failed', 'closed'].includes(st) ? bad + 1 : 0;
    if (bad >= 2) { clearInterval(iv); onDead(); }
  }, 2000);
}
window.addEventListener('beforeunload', () => {
  try { if (getState().isHost) broadcast({ type: 'bye' }); else toHost({ type: 'bye' }); } catch { /* */ }
  setTimeout(() => { try { E.peer?.destroy(); } catch { /* */ } }, 0);
});

function enterStudio() {
  const s = getState();
  setState({ screen: 'studio', lobbyBusy: false });
  if (s.isHost) {
    setState({ roster: [] });
    hostUpsert(s.me.id, { name: s.me.name, role: s.me.role, mic: !!E.mic, micMuted: s.mic.muted, host: true, hasVideo: !!E.myState.hasVideo, dur: E.myState.dur, file: E.myState.file, rec: 'idle' });
    lsSet('dz-hosted', s.code);
  }
  history.replaceState(null, '', location.pathname + location.search + '#' + s.code);
  publishTakes();
  if (!E.entered) { E.entered = true; initLat(); restoreSaved(); }
  touchRoom();
}

/* ---------- входящие сообщения ---------- */
function hostOnData(conn: DataConnection, m: Msg) {
  const id = conn.peer;
  switch (m.type) {
    case 'hello':
      conn.send({ type: 'welcome', mode: getState().mode, loop: getState().loop, takes: E.takes.map(packTake) });
      hostUpsert(id, { name: String(m.name || 'Гость').slice(0, 24), role: String(m.role || '').slice(0, 32), mic: !!m.mic, micMuted: !!m.micMuted, hasVideo: false, rec: 'idle' });
      toast((m.name || 'Гость') + (m.rejoin ? ' снова с нами' : ' в комнате'));
      break;
    case 'status': {
      const ok: Partial<Person> = {};
      for (const k of ['name', 'role', 'hasVideo', 'dur', 'file', 'rec', 'mic', 'micMuted', 'ping', 'relay'] as const) if (k in m) (ok as Record<string, unknown>)[k] = m[k];
      hostUpsert(id, ok); break;
    }
    case 'ctl': if (m.a === 'sync' || hostBusy()) break; applyCtl(m as CtlMsg); broadcast({ type: 'ctl', a: m.a, t: m.t, from: id }); break;
    case 'watch': broadcast(m); doWatch(m.id); break;
    case 'bye': if (E.conns.get(id) === conn) { hostDrop(id); try { conn.close(); } catch { /* */ } } break;
    case 'takes': mergeTakes(m.takes, id); break;
    case 'ping': try { conn.send({ type: 'pong', ts: m.ts }); } catch { /* */ } break;
    case 'mix': if (applyMix(m as unknown as MixMsg)) broadcast(m, id); break;
    case 'deltrack': removeTrack(m.takeId, id); broadcast({ type: 'deltrack', takeId: m.takeId, peerId: id }, id); break;
    case 'loop': applyLoop(m.loop); broadcast({ type: 'loop', loop: getState().loop }, id); break;
    case 'patch': storePatch(m.takeId, id, m.patch); broadcast({ type: 'patch', takeId: m.takeId, pid: id, patch: m.patch }, id); break;
    case 'unpatch': removePatch(m.takeId, id, m.id); broadcast({ type: 'unpatch', takeId: m.takeId, pid: id, id: m.id }, id); break;
    case 'track': {
      const p = getState().roster.find(x => x.id === id);
      const t = { takeId: m.takeId, peerId: id, name: p?.name || m.name, start: m.start, mime: m.mime, data: m.data };
      storeTrack(m.takeId, id, t); broadcast({ type: 'track', ...t }, id); break;
    }
  }
}

function clientOnData(m: Msg) {
  switch (m.type) {
    case 'welcome':
      setState({ mode: m.mode as Mode });
      if (m.loop) applyLoop(m.loop);
      for (const tk of m.takes || []) { addTake(tk); for (const [pid, t] of Object.entries(tk.tracks || {})) storeTrack(tk.id, pid, t as never); }
      break;
    case 'roster': setState({ roster: m.roster }); syncCalls(); break;
    case 'mode': setState({ mode: m.mode }); syncCalls(); break;
    case 'ctl':
      if (m.a === 'sync') { applySync(m as CtlMsg); break; }
      if (m.from === getState().me.id) { E.pendingCtl = 0; applyCtl(m as CtlMsg, true); } else applyCtl(m as CtlMsg);
      break;
    case 'take': addTake(m.take); beginRecording(E.takes.find(t => t.id === m.take.id)); break;
    case 'stop': stopRecording(); break;
    case 'track': storeTrack(m.takeId, m.peerId, m as never); break;
    case 'reveal': doReveal(m.id); break;
    case 'watch': doWatch(m.id); break;
    case 'bye': hostLost(); break;
    case 'pong': {
      const rtt = performance.now() - m.ts;
      if (rtt > 0 && rtt < 5000) E.rtt = E.rtt ? (rtt > E.rtt * 3 ? E.rtt : E.rtt * 0.7 + rtt * 0.3) : rtt;
      break;
    }
    case 'deltake': removeTake(m.id); break;
    case 'addtake': addTake(m.take); break;
    case 'mix': applyMix(m as unknown as MixMsg); break;
    case 'deltrack': removeTrack(m.takeId, m.peerId); break;
    case 'loop': applyLoop(m.loop); break;
    case 'patch': storePatch(m.takeId, m.pid, m.patch); break;
    case 'unpatch': removePatch(m.takeId, m.pid, m.id); break;
  }
}

/* ---------- пинг ---------- */
async function isRelay(pc: RTCPeerConnection) {
  try {
    const st = await pc.getStats();
    let pair: RTCIceCandidatePairStats | null = null;
    st.forEach(r => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = st.get(r.selectedCandidatePairId); });
    if (!pair) st.forEach(r => { if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
    if (!pair) return false;
    const p = pair as RTCIceCandidatePairStats;
    return [st.get(p.localCandidateId), st.get(p.remoteCandidateId)].some(c => c && c.candidateType === 'relay');
  } catch { return false; }
}
let lastPing = { ping: -1, relay: null as boolean | null };
setInterval(async () => {
  if (getState().isHost || !E.hostConn?.open) return;
  try { E.hostConn.send({ type: 'ping', ts: performance.now() }); } catch { /* */ }
  if (!E.rtt) return;
  E.relay = E.hostConn.peerConnection ? await isRelay(E.hostConn.peerConnection) : false;
  const ping = Math.round(E.rtt);
  if (Math.abs(ping - lastPing.ping) > 8 || E.relay !== lastPing.relay) { lastPing = { ping, relay: E.relay }; myStatus({ ping, relay: E.relay }); }
}, 2500);

/* ---------- режим и профиль ---------- */
export function setMode(mode: Mode) {
  const s = getState();
  if (!s.isHost || E.rec || s.mode === mode) return;
  setState({ mode });
  broadcast({ type: 'mode', mode });
  syncCalls();
}
let profT: ReturnType<typeof setTimeout> | undefined;
export function setProfile(key: 'name' | 'role', value: string) {
  setState(s => ({ me: { ...s.me, [key]: value } }));
  if (getState().screen !== 'studio') return;
  clearTimeout(profT);
  profT = setTimeout(() => {
    const v = value.trim().slice(0, key === 'name' ? 24 : 32);
    if (key === 'name' && !v) return;
    lsSet(key === 'name' ? 'dz-name-v2' : 'dz-role-v2', v);
    myStatus({ [key]: v });
  }, 500);
}
