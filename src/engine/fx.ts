/*
 * Эффекты голоса. Цепочка строится в любом контексте Web Audio: в живом (просмотр дубля)
 * и в офлайн-контексте (скачивание WAV), поэтому звучит одинаково и там, и там.
 * Эффект — общая настройка голоса в дубле, как громкость и сдвиг.
 */
export type Fx = 'none' | 'radio' | 'phone' | 'megaphone' | 'robot' | 'cave' | 'hall' | 'underwater';

export const FX: { id: Fx; label: string; hint: string }[] = [
  { id: 'none', label: 'Без эффекта', hint: 'Чистый голос' },
  { id: 'radio', label: 'Рация', hint: 'Узкая полоса и хрип, как у полиции' },
  { id: 'phone', label: 'Телефон', hint: 'Разговор по телефону' },
  { id: 'megaphone', label: 'Мегафон', hint: 'Резкий и громкий' },
  { id: 'robot', label: 'Робот', hint: 'Металлический голос' },
  { id: 'cave', label: 'Пещера', hint: 'Эхо и длинный хвост' },
  { id: 'hall', label: 'Зал', hint: 'Большое помещение' },
  { id: 'underwater', label: 'Под водой', hint: 'Глухо и булькает' },
];
export const isFx = (v: unknown): v is Fx => FX.some(f => f.id === v);
/** У этих эффектов есть «хвост» — при сведении нужно запасти время в конце. */
export const fxTail = (fx: Fx) => (fx === 'cave' ? 3.5 : fx === 'hall' ? 2.5 : 0);

function curve(k: number) {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i * 2) / n - 1; c[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); }
  return c;
}

/** Импульс реверберации: затухающий шум, по одному на контекст и длину. */
const irCache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();
function impulse(ac: BaseAudioContext, sec: number, decay: number) {
  const key = sec + '|' + decay;
  let m = irCache.get(ac);
  if (!m) irCache.set(ac, (m = new Map()));
  const hit = m.get(key);
  if (hit) return hit;
  const len = Math.round(ac.sampleRate * sec), b = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  m.set(key, b);
  return b;
}

export interface FxChain { input: AudioNode; stop: () => void }

/** Собрать цепочку: input → эффект → dest. stop() глушит генераторы (у «Робота»). */
export function buildFx(ac: BaseAudioContext, fx: Fx, dest: AudioNode): FxChain {
  const input = ac.createGain();
  const stops: (() => void)[] = [];
  const out = (gain: number) => { const g = ac.createGain(); g.gain.value = gain; g.connect(dest); return g; };
  const filt = (type: BiquadFilterType, f: number, q = 0.7, gain = 0) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b; };
  const shaper = (k: number) => { const w = ac.createWaveShaper(); w.curve = curve(k); w.oversample = '2x'; return w; };
  const chain = (...nodes: AudioNode[]) => { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); };

  switch (fx) {
    case 'radio':
      chain(input, filt('highpass', 700, 1), filt('lowpass', 2600, 1), shaper(18), filt('peaking', 1600, 1, 5), out(0.5));
      break;
    case 'phone':
      chain(input, filt('highpass', 380, 0.9), filt('lowpass', 3300, 0.9), filt('peaking', 1400, 1.2, 6), shaper(5), out(0.62));
      break;
    case 'megaphone':
      chain(input, filt('highpass', 900, 1.2), filt('peaking', 2200, 1.5, 9), shaper(45), filt('lowpass', 4200, 0.8), out(0.58));
      break;
    case 'robot': {
      // кольцевая модуляция: голос умножается на низкую синусоиду — получается «металл»
      const ring = ac.createGain(); ring.gain.value = 0;
      const osc = ac.createOscillator(); osc.type = 'sine'; osc.frequency.value = 55;
      osc.connect(ring.gain); osc.start();
      stops.push(() => { try { osc.stop(); } catch { /* уже */ } });
      const comb = ac.createDelay(0.05); comb.delayTime.value = 0.012;
      const fb = ac.createGain(); fb.gain.value = 0.45;
      chain(input, filt('highpass', 160), ring, comb, fb, comb);
      const o = out(0.86); ring.connect(o); comb.connect(o);
      break;
    }
    case 'cave': {
      const dry = out(0.9); input.connect(dry);
      const delay = ac.createDelay(1); delay.delayTime.value = 0.32;
      const fb = ac.createGain(); fb.gain.value = 0.42;
      const tone = filt('lowpass', 1800);
      chain(input, delay, tone, fb, delay);
      tone.connect(out(0.5));
      const verb = ac.createConvolver(); verb.buffer = impulse(ac, 3.2, 2.2);
      chain(input, verb, out(0.55));
      break;
    }
    case 'hall': {
      input.connect(out(0.85));
      const verb = ac.createConvolver(); verb.buffer = impulse(ac, 2.2, 3);
      chain(input, filt('highpass', 200), verb, out(0.4));
      break;
    }
    case 'underwater': {
      const lp = filt('lowpass', 520, 4);
      // фильтр медленно «плавает» — звук булькает
      const lfo = ac.createOscillator(); lfo.frequency.value = 2.2;
      const depth = ac.createGain(); depth.gain.value = 180;
      lfo.connect(depth).connect(lp.frequency); lfo.start();
      stops.push(() => { try { lfo.stop(); } catch { /* уже */ } });
      chain(input, lp, out(0.88));
      break;
    }
    default:
      input.connect(dest);
  }
  return { input, stop: () => stops.forEach(f => f()) };
}
