/** Публичные действия движка для компонентов. */
import { E, video } from './core';
import { useStore } from '../store';
import { dubSourceCount, voiceLayers } from './dub';
import { getTake } from './core';
import { analyzeCalib } from './calib';
import { remoteGains } from './live';
import { initAudio, liveBus } from './audio';
import { mergeTakes } from './takes';

export { video, dur } from './core';
export { applyGains, saveAudioPrefs, micLevel } from './audio';
export { lobbyGo, becomeHost, setMode, setProfile } from './net';
export { ctl, togglePlay, jump, frameStep } from './sync';
export { startTake, stopTake, revealTake, watchTake, deleteTake, removeMine, dubOff } from './recorder';
export { setMix, tStart } from './takes';
export { previewSelf } from './dub';
export { exportWav, exportVideo, downloadTrack, cancelExport } from './exporter';
export { saveProject, openProject, refreshRecent, forgetRoom } from './storage';
export { loadVideoFile, registerPlayer, toggleFullscreen } from './video';
export { toggleMute, toggleDeafen, setPeerVolume, togglePeerMute, switchMic, retryMic, applyPeerVolumes } from './live';
export { runCalib, setLat } from './calib';
export { markA, markB, toggleLoop, clearLoop, setLoop, hasLoop } from './loop';
export { punchIn, cancelPunch, undoPatch } from './punch';

// Для автотестов и отладки из консоли.
const layers = (takeId: string, pid: string) => { const tr = getTake(takeId)?.tracks[pid]; return tr ? voiceLayers(tr).map(l => ({ start: +l.start.toFixed(2), dur: +l.buf.duration.toFixed(2), spans: l.spans.map(([s, e]) => [+s.toFixed(2), e > 1e8 ? 'inf' : +e.toFixed(2)]) })) : null; };
window.__dz = { E, video, store: useStore, dubSourceCount, analyzeCalib, remoteGains, liveGain: () => liveBus?.gain.value, layers, mergeTakes, initAudio };
