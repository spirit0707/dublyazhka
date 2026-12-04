import type Peer from 'peerjs';
import type { DataConnection, MediaConnection } from 'peerjs';
import type { Mode, Person } from '../store';

/** Голос одного человека в дубле. Буфер и узлы Web Audio живут здесь, вне React. */
export interface Track {
  name: string;
  start: number;        // время видео, с которого начинается запись (с учётом задержки)
  mime: string;
  buf: ArrayBuffer;
  audio: AudioBuffer | null;
  failed: boolean;
  vol: number;
  mute: boolean;
  nudge: number;        // мс, общий для комнаты
  gain: GainNode;
  tk: string;           // id дубля
}

export interface Take {
  id: string;
  n: number;
  t0: number;
  mode: Mode;
  revealed: boolean;
  shift: number;        // сдвиг всех голосов, мс
  tracks: Record<string, Track>;
}

/** То, что передаётся по сети и хранится в IndexedDB / файле проекта. */
export interface PackedTrack { name: string; start: number; mime: string; data: ArrayBuffer; vol?: number; mute?: boolean; nudge?: number }
export interface PackedTake { id: string; n: number; t0: number; mode: Mode; revealed: boolean; shift?: number; tracks?: Record<string, PackedTrack> }

export interface Rec {
  take: Take;
  dummy: boolean;
  r?: MediaRecorder;
  chunks: Blob[];
  zero: number;
  startVid: number;
  played: boolean;
  playPerf: number;
}

export const E = {
  peer: null as Peer | null,
  hostConn: null as DataConnection | null,
  conns: new Map<string, DataConnection>(),
  calls: new Map<string, MediaConnection>(),
  entered: false,
  pendingCtl: 0,
  rtt: 0,
  relay: false,
  myState: {} as Partial<Person>,
  takes: [] as Take[],
  rec: null as Rec | null,
  videoFile: null as File | null,
  mic: null as MediaStream | null,
  liveStream: null as MediaStream | null,
  playerEl: null as HTMLElement | null,
};

/** Один видеоэлемент на всё приложение: его подключает к себе плеер, а звук идёт через Web Audio. */
export const video = document.createElement('video');
video.playsInline = true;
video.preload = 'auto';
video.className = 'player-video';

export const dur = () => (isFinite(video.duration) ? video.duration : 0);
export const getTake = (id: string | null | undefined) => (id ? E.takes.find(t => t.id === id) : undefined);
