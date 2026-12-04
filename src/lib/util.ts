export const fmt = (sec: number): string => {
  const t = Math.max(0, +sec || 0);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = Math.floor(t % 60);
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
};
export const fmtMs = (v: number) => (v > 0 ? '+' : '') + v + ' мс';
export const MB = (n: number) => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' МБ';
export const uid = () => Math.random().toString(36).slice(2, 10);
export const hue = (id: string) => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
export const once = (el: EventTarget, ev: string) => new Promise<Event>(r => el.addEventListener(ev, r, { once: true }));
export const safeName = (s: string) => String(s).replace(/[^\p{L}\p{N} _.-]/gu, '').trim() || 'голос';
export const newCode = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; return Array.from({ length: 5 }, () => A[Math.floor(Math.random() * A.length)]).join(''); };
export const takesWord = (n: number) =>
  n % 10 === 1 && n % 100 !== 11 ? 'дубль' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'дубля' : 'дублей';

export function lsGet<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v == null ? fallback : (JSON.parse(v) as T); } catch { return fallback; }
}
export function lsSet(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* приватный режим */ }
}

export async function toArrayBuffer(d: unknown): Promise<ArrayBuffer | null> {
  if (d instanceof ArrayBuffer) return d;
  if (d instanceof Blob) return d.arrayBuffer();
  if (ArrayBuffer.isView(d)) return d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) as ArrayBuffer;
  return null;
}
