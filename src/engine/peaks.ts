/** Огибающая звука для отрисовки волны: максимум громкости на каждые 5 мс. Считается один раз на буфер. */
export const PEAK_RATE = 200; // точек в секунду

const cache = new WeakMap<AudioBuffer, { peaks: Float32Array; max: number }>();

export function peaksOf(buf: AudioBuffer) {
  const hit = cache.get(buf);
  if (hit) return hit;
  const step = Math.max(1, Math.round(buf.sampleRate / PEAK_RATE));
  const n = Math.ceil(buf.length / step);
  const peaks = new Float32Array(n);
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  let max = 0;
  for (let i = 0; i < n; i++) {
    let m = 0;
    const a = i * step, b = Math.min(buf.length, a + step);
    for (const d of chans) for (let j = a; j < b; j++) { const v = d[j] < 0 ? -d[j] : d[j]; if (v > m) m = v; }
    peaks[i] = m;
    if (m > max) max = m;
  }
  const out = { peaks, max };
  cache.set(buf, out);
  return out;
}
