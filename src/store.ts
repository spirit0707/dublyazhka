import { create } from 'zustand';
import { lsGet, lsSet } from './lib/util';

export type Mode = 'live' | 'blind';
export type RecStatus = 'idle' | 'rec' | 'sending' | 'sent';
export type LatSrc = 'auto' | 'calib' | 'manual';

export interface Person {
  id: string;
  name: string;
  role?: string;
  mic?: boolean;
  micMuted?: boolean;
  host?: boolean;
  hasVideo?: boolean;
  dur?: number;
  file?: string;
  rec?: RecStatus;
  ping?: number;
  relay?: boolean;
}

export interface TrackView {
  pid: string;
  name: string;
  vol: number;
  mute: boolean;
  nudge: number;
  fx: string;
  ready: boolean;
  failed: boolean;
  start: number;
  duration: number;
  mime: string;
  patches: { id: string; a: number; b: number }[];
}

export interface TakeView {
  id: string;
  n: number;
  t0: number;
  mode: Mode;
  revealed: boolean;
  shift: number;
  tracks: TrackView[];
}

export interface FileLink { name: string; url: string; size: number }
export interface RecentRoom { code: string; at: number; host: boolean; takes: number; video: string }
export interface MicDevice { id: string; label: string }
export interface Loop { a: number | null; b: number | null; on: boolean }
export interface Punch { takeId: string; a: number; b: number; phase: 'count' | 'rec' }

export type Theme = 'dark' | 'light';

export interface State {
  theme: Theme;
  screen: 'lobby' | 'studio';
  lobbyError: string;
  lobbyBusy: boolean;
  reclaimCode: string | null;
  recent: RecentRoom[];

  me: { id: string; name: string; role: string };
  code: string;
  isHost: boolean;
  roster: Person[];
  mode: Mode;
  waiting: boolean;
  waitText: string;

  takes: TakeView[];
  activeTake: string | null;
  selTake: string | null;
  recTakeId: string | null;
  recPlayedAt: number | null;
  countdown: { label: string; n: number } | null;
  exporting: { progress: string } | null;
  loop: Loop;
  punch: Punch | null;

  video: { loaded: boolean; name: string; duration: number };

  mic: { ok: boolean; error: string; muted: boolean; deviceId: string; devices: MicDevice[] };
  deafened: boolean;
  speaking: Record<string, boolean>;

  volume: number;      // звук серии у меня
  origUnder: number;   // звук серии под озвучкой
  dubVol: number;      // громкость озвучки у меня
  friendsVol: number;  // общая громкость живых голосов
  peerVol: Record<string, number>;
  peerMuted: Record<string, boolean>;

  lat: number;
  latSrc: LatSrc;
  calibOpen: boolean;

  files: FileLink[];
  filesHidden: boolean;
  toast: { text: string; id: number } | null;
}

const audioPrefs = lsGet('dz-audio', { volume: 1, origUnder: 0.2, dubVol: 1, friendsVol: 1, peerVol: {} as Record<string, number> });
// живые голоса играют через <audio>, а он громче 100% не умеет
const cap1 = (v: unknown) => Math.max(0, Math.min(1, Number.isFinite(+(v as number)) ? +(v as number) : 1));
audioPrefs.friendsVol = cap1(audioPrefs.friendsVol);
audioPrefs.peerVol = Object.fromEntries(Object.entries(audioPrefs.peerVol || {}).map(([k, v]) => [k, cap1(v)]));

export const useStore = create<State>()(() => ({
  theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  screen: 'lobby',
  lobbyError: '',
  lobbyBusy: false,
  reclaimCode: null,
  recent: [],

  me: { id: '', name: lsGet('dz-name-v2', ''), role: lsGet('dz-role-v2', '') },
  code: '',
  isHost: false,
  roster: [],
  mode: 'live',
  waiting: false,
  waitText: '',

  takes: [],
  activeTake: null,
  selTake: null,
  recTakeId: null,
  recPlayedAt: null,
  countdown: null,
  exporting: null,
  loop: { a: null, b: null, on: false },
  punch: null,

  video: { loaded: false, name: '', duration: 0 },

  mic: { ok: false, error: '', muted: false, deviceId: lsGet('dz-mic', ''), devices: [] },
  deafened: false,
  speaking: {},

  volume: audioPrefs.volume,
  origUnder: audioPrefs.origUnder,
  dubVol: audioPrefs.dubVol,
  friendsVol: audioPrefs.friendsVol,
  peerVol: audioPrefs.peerVol || {},
  peerMuted: {},

  lat: 0,
  latSrc: 'auto',
  calibOpen: false,

  files: [],
  filesHidden: false,
  toast: null,
}));

export const getState = useStore.getState;
export const setState = useStore.setState;

let toastId = 0;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string) {
  clearTimeout(toastTimer);
  setState({ toast: { text, id: ++toastId } });
  toastTimer = setTimeout(() => setState({ toast: null }), 3400);
}

/** Переключить тему: запоминается в браузере, первая — как в системе. */
export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'light' ? '#f5f5f6' : '#09090b');
  lsSet('dz-theme', theme);
  setState({ theme });
}
