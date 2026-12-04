import type { PeerOptions } from 'peerjs';

export const PREFIX = 'dublyazhka-v1-';

const qs = new URLSearchParams(location.search);
const clean = (s?: string) => (s ?? '').trim().replace(/^(?:https?|wss?):?\/+/i, '').replace(/\/+$/, '');

/** Свой сервер соединений: задаётся переменной VITE_SIGNAL_SERVER (файл .env или настройки Netlify). */
export const SIGNAL_SERVER = clean(import.meta.env.VITE_SIGNAL_SERVER);
export const OWN_SERVER = !!SIGNAL_SERVER && !qs.get('host') && qs.get('server') !== 'cloud';

/** Бесплатный сервер на Render просыпается до минуты — на своём сервере ждём ~1,5 минуты. */
export const MAX_NET = OWN_SERVER ? 10 : 3;
export const netDelay = (n: number) => Math.min(10000, 1500 * (n + 1));

export const peerOptions: PeerOptions = (() => {
  const o: PeerOptions = {
    debug: 1,
    config: {
      iceServers: [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] },
        { urls: 'stun:stun.cloudflare.com:3478' },
        { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
      ],
    },
  };
  if (qs.get('host')) Object.assign(o, { host: qs.get('host')!, port: +(qs.get('port') || 443), path: qs.get('path') || '/', secure: qs.get('secure') !== '0' });
  else if (OWN_SERVER) Object.assign(o, { host: SIGNAL_SERVER, port: 443, path: '/', secure: true });
  const turn = qs.get('turn');
  if (turn) o.config!.iceServers!.unshift({ urls: turn.split(','), username: qs.get('tu') || '', credential: qs.get('tp') || '' });
  if (qs.get('ice') === 'none') o.config = { iceServers: [] };
  return o;
})();

/** Будим бесплатный сервер заранее, пока человек вводит имя. */
export function wakeServer() {
  if (OWN_SERVER) fetch('https://' + SIGNAL_SERVER + '/', { mode: 'no-cors' }).catch(() => {});
}
