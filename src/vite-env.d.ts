/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SIGNAL_SERVER?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface HTMLVideoElement {
  mozCaptureStream?: () => MediaStream;
  webkitEnterFullscreen?: () => void;
}
interface HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}
interface Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
}
interface Window {
  webkitAudioContext?: typeof AudioContext;
  __dz?: unknown;
}
