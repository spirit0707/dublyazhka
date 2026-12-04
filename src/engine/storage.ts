import { E, getTake, type PackedTake, type Take } from './core';
import { mergeTakes, packTake } from './takes';
import { toHost } from './net';
import { download } from './files';
import { getState, setState, toast, type RecentRoom } from '../store';
import { lsGet } from '../lib/util';

/* ---------- IndexedDB: дубли по коду комнаты ---------- */
let dbP: Promise<IDBDatabase | null> | null = null;
function openDb() {
  if (!dbP) dbP = new Promise<IDBDatabase>((res, rej) => {
    if (!window.indexedDB) return rej(new Error('IndexedDB недоступен'));
    const r = indexedDB.open('dublyazhka', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('takes', { keyPath: 'key' }).createIndex('code', 'code');
      d.createObjectStore('rooms', { keyPath: 'code' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }).catch(e => { console.warn('idb', e); return null; });
  return dbP;
}

async function idb<T = unknown>(store: 'takes' | 'rooms', mode: IDBTransactionMode, fn: (st: IDBObjectStore) => IDBRequest | void): Promise<T | null> {
  const d = await openDb();
  if (!d) return null;
  return new Promise<T | null>((res, rej) => {
    const tx = d.transaction(store, mode);
    let out: T | null = null;
    const r = fn(tx.objectStore(store));
    if (r) r.onsuccess = () => { out = r.result as T; };
    tx.oncomplete = () => res(out);
    tx.onerror = tx.onabort = () => rej(tx.error);
  }).catch(e => {
    console.warn('idb', e);
    if (/quota/i.test((e as Error)?.name || '')) toast('В браузере кончилось место для дублей — сохрани проект файлом');
    return null;
  });
}

const saveT: Record<string, ReturnType<typeof setTimeout>> = {};
let askedPersist = false;

export function saveTake(tk: Take) {
  const code = getState().code;
  if (!tk || !code) return;
  clearTimeout(saveT[tk.id]);
  saveT[tk.id] = setTimeout(() => {
    if (!getTake(tk.id)) return;
    idb('takes', 'readwrite', st => st.put({ key: code + '|' + tk.id, code, ...packTake(tk), savedAt: Date.now() }));
    touchRoom();
    if (!askedPersist) { askedPersist = true; navigator.storage?.persist?.().catch(() => {}); }
  }, 700);
}

export function unsaveTake(id: string) {
  clearTimeout(saveT[id]);
  const code = getState().code;
  if (code) { idb('takes', 'readwrite', st => st.delete(code + '|' + id)); touchRoom(); }
}

export function touchRoom() {
  const s = getState();
  if (!s.code) return;
  idb('rooms', 'readwrite', st => st.put({ code: s.code, at: Date.now(), host: s.isHost || lsGet('dz-hosted', '') === s.code, takes: E.takes.length, video: s.video.name || '' }));
}

export async function restoreSaved() {
  const code = getState().code;
  const list = (await idb<PackedTake[]>('takes', 'readonly', st => st.index('code').getAll(code))) || [];
  touchRoom();
  if (!list.length) return;
  const fresh = list.filter(t => !getTake(t.id)).length;
  mergeTakes(list, null);
  if (!getState().isHost) toHost({ type: 'takes', takes: list });
  if (fresh) toast('Из прошлых сессий вернулись дубли: ' + fresh);
}

export async function refreshRecent() {
  const rooms = ((await idb<RecentRoom[]>('rooms', 'readonly', st => st.getAll())) || []).sort((a, b) => b.at - a.at).slice(0, 8);
  setState({ recent: rooms });
}

export async function forgetRoom(code: string) {
  const keys = (await idb<IDBValidKey[]>('takes', 'readonly', st => st.index('code').getAllKeys(code))) || [];
  await idb('takes', 'readwrite', st => { keys.forEach(k => st.delete(k)); });
  await idb('rooms', 'readwrite', st => st.delete(code));
  refreshRecent();
}

/* ---------- файл проекта: DUBL + длина заголовка + JSON + звуковые дорожки подряд ---------- */
export function saveProject() {
  if (!E.takes.length) return toast('Пока нечего сохранять');
  const s = getState();
  const bufs: ArrayBuffer[] = [];
  let off = 0;
  const head = {
    app: 'dublyazhka', v: 2, code: s.code, video: s.video.name, savedAt: Date.now(),
    takes: E.takes.map(tk => ({
      id: tk.id, n: tk.n, t0: tk.t0, mode: tk.mode, revealed: tk.revealed, shift: tk.shift || 0,
      tracks: Object.entries(tk.tracks).map(([pid, t]) => {
        const len = t.buf.byteLength; bufs.push(t.buf);
        const r = { pid, name: t.name, start: t.start, mime: t.mime, vol: t.vol, mute: t.mute, nudge: t.nudge, fx: t.fx, off, len, patches: [] as object[] };
        off += len;
        for (const p of t.patches) {
          bufs.push(p.buf);
          r.patches.push({ id: p.id, a: p.a, b: p.b, start: p.start, mime: p.mime, at: p.at, off, len: p.buf.byteLength });
          off += p.buf.byteLength;
        }
        return r;
      }),
    })),
  };
  const json = new TextEncoder().encode(JSON.stringify(head));
  const pre = new Uint8Array(8);
  pre.set([68, 85, 66, 76]);
  new DataView(pre.buffer).setUint32(4, json.byteLength, true);
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  download(new Blob([pre, json, ...bufs], { type: 'application/octet-stream' }), `Дубляжка ${s.code} ${stamp}.dublyazhka`);
}

interface HeadPatch { id: string; a: number; b: number; start: number; mime: string; at?: number; off: number; len: number }
interface HeadTrack { pid: string; name: string; start: number; mime: string; vol?: number; mute?: boolean; nudge?: number; fx?: string; off: number; len: number; patches?: HeadPatch[] }
interface HeadTake { id: string; n: number; t0: number; mode: string; revealed: boolean; shift?: number; tracks?: HeadTrack[] }

export async function openProject(f: File) {
  try {
    const ab = await f.arrayBuffer(), u = new Uint8Array(ab);
    if (String.fromCharCode(...u.slice(0, 4)) !== 'DUBL') throw new Error('это не файл проекта Дубляжки');
    const hl = new DataView(ab).getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(u.slice(8, 8 + hl))) as { app?: string; takes?: HeadTake[] };
    if (head.app !== 'dublyazhka' || !Array.isArray(head.takes)) throw new Error('файл повреждён');
    const base = 8 + hl;
    const list: PackedTake[] = head.takes.map(tk => ({
      id: String(tk.id), n: +tk.n || 1, t0: +tk.t0 || 0, mode: tk.mode === 'blind' ? 'blind' : 'live', revealed: !!tk.revealed, shift: +(tk.shift || 0),
      tracks: Object.fromEntries((tk.tracks || []).map(t => [String(t.pid), {
        name: t.name, start: +t.start || 0, mime: t.mime, vol: t.vol, mute: t.mute, nudge: t.nudge, fx: t.fx, data: ab.slice(base + t.off, base + t.off + t.len),
        patches: (t.patches || []).map(p => ({ id: String(p.id), a: +p.a, b: +p.b, start: +p.start, mime: p.mime, at: p.at, data: ab.slice(base + p.off, base + p.off + p.len) })),
      }])),
    }));
    const fresh = list.filter(t => !getTake(t.id)).length;
    mergeTakes(list, null);
    if (!getState().isHost) toHost({ type: 'takes', takes: list });
    toast(fresh ? `Проект открыт: добавлено дублей ${fresh}` : 'Все дубли из файла уже есть в комнате');
  } catch (err) {
    toast('Не получилось открыть проект: ' + (err as Error).message);
  }
}
