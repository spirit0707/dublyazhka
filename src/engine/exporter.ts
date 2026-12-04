import { E, dur, getTake, video, type Track } from './core';
import { applyGains, ctx, master } from './audio';
import { audible, publishTakes, tEnd, tStart } from './takes';
import { scheduleVoice } from './dub';
import { buildFx, fxTail } from './fx';
import { download } from './files';
import { wavBlob } from '../lib/wav';
import { fmt, once, safeName, sleep } from '../lib/util';
import { getState, setState, toast } from '../store';

function span(trs: Track[]) {
  return { from: Math.min(...trs.map(tStart)), to: Math.max(...trs.map(tEnd)) };
}

export async function exportWav(takeId: string) {
  const tk = getTake(takeId);
  if (!tk) return;
  const trs = audible(tk);
  if (!trs.length) return toast('Нет голосов для сведения');
  const { from, to } = span(trs), sr = 48000, tail = Math.max(0, ...trs.map(t => fxTail(t.fx)));
  const oc = new OfflineAudioContext(2, Math.ceil((to - from + tail) * sr) + sr / 10, sr);
  for (const t of trs) {
    const g = oc.createGain();
    g.gain.value = t.vol; g.connect(oc.destination);
    // с эффектом, заплатками и кроссфейдами — как при просмотре
    scheduleVoice(oc, t, buildFx(oc, t.fx, g).input, 0, from, []);
  }
  toast('Свожу голоса…');
  download(wavBlob(await oc.startRendering()), `Дубль ${tk.n} - голоса.wav`);
}

export function downloadTrack(takeId: string, pid: string) {
  const tk = getTake(takeId), tr = tk?.tracks[pid];
  if (!tk || !tr) return;
  const ext = tr.mime.includes('mp4') ? 'm4a' : tr.mime.includes('ogg') ? 'ogg' : 'webm';
  download(new Blob([tr.buf], { type: tr.mime }), `Дубль ${tk.n} - ${safeName(tr.name)}.${ext}`);
}

/** Видео с озвучкой: кадры рисуются на canvas (это умеет и Safari), звук — общий микс, запись в MP4. */
export async function exportVideo(takeId: string) {
  const tk = getTake(takeId);
  if (!tk) return;
  if (E.rec || getState().exporting || getState().punch) return;
  if (!video.src || !video.readyState) return toast('Сначала открой видео серии');
  const trs = audible(tk);
  if (!trs.length) return toast('Нет голосов для сведения');
  const cv = document.createElement('canvas');
  if (!cv.captureStream || !window.MediaRecorder) return toast('Этот браузер не умеет собирать видео. Обнови Safari или открой в Chrome');
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720, k = Math.min(1, 1920 / vw, 1080 / vh);
  cv.width = Math.round((vw * k) / 2) * 2; cv.height = Math.round((vh * k) / 2) * 2;
  const g = cv.getContext('2d')!;
  const draw = () => { try { g.drawImage(video, 0, 0, cv.width, cv.height); } catch { /* кадр не готов */ } };
  const { from: f0, to: t0 } = span(trs);
  const tail = Math.max(0, ...trs.map(t => fxTail(t.fx)));
  const from = Math.max(0, Math.min(tk.t0, f0) - 0.3), to = Math.min(dur(), t0 + 0.7 + tail);
  const vt = cv.captureStream(30).getVideoTracks()[0];
  const dest = ctx.createMediaStreamDestination(); master.connect(dest);
  const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mime = types.find(m => MediaRecorder.isTypeSupported(m)) || '';
  let r: MediaRecorder;
  try { r = new MediaRecorder(new MediaStream([vt, ...dest.stream.getAudioTracks()]), mime ? { mimeType: mime, videoBitsPerSecond: 6e6, audioBitsPerSecond: 192000 } : {}); }
  catch (e) { try { master.disconnect(dest); } catch { /* */ } vt.stop(); return toast('Не получилось начать запись видео: ' + (e as Error).message); }
  const chunks: Blob[] = [];
  r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  setState({ exporting: { progress: '' }, activeTake: tk.id });
  applyGains(); publishTakes();
  video.pause();
  const seek = once(video, 'seeked');
  video.currentTime = from;
  await Promise.race([seek, sleep(2000)]); draw();
  let drawing = true;
  const rvfc = 'requestVideoFrameCallback' in video;
  const tick = () => { if (!drawing) return; draw(); if (rvfc) video.requestVideoFrameCallback(tick); else requestAnimationFrame(tick); };
  tick();
  r.start(1000);
  await video.play().catch(() => {});
  await new Promise<void>(res => {
    const iv = setInterval(() => {
      const ex = getState().exporting;
      if (ex) setState({ exporting: { progress: fmt(video.currentTime - from) + ' из ' + fmt(to - from) } });
      if (!ex || video.currentTime >= to || video.ended) { clearInterval(iv); res(); }
    }, 250);
  });
  const cancelled = !getState().exporting;
  video.pause(); drawing = false;
  r.stop(); await once(r, 'stop');
  try { master.disconnect(dest); } catch { /* */ }
  vt.stop();
  setState({ exporting: null });
  if (cancelled) return;
  const type = r.mimeType || mime || 'video/webm', ext = type.includes('mp4') ? 'mp4' : 'webm';
  download(new Blob(chunks, { type }), `Дубль ${tk.n} - с озвучкой.${ext}`);
  toast(ext === 'mp4' ? 'MP4 готов' : 'Этот браузер умеет только WebM — файл готов');
}
export function cancelExport() { setState({ exporting: null }); }
