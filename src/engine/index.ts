/** Публичные действия движка для компонентов. */
import { E, video } from './core';
import { useStore } from '../store';
import { dubSourceCount } from './dub';
import { analyzeCalib } from './calib';
import { remoteGains } from './live';
import { liveBus } from './audio';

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

// Для автотестов и отладки из консоли.
window.__dz = { E, video, store: useStore, dubSourceCount, analyzeCalib, remoteGains, liveGain: () => liveBus?.gain.value };
