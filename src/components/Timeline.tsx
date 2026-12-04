import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, type TakeView, type TrackView } from '../store';
import { ctl, setMix, video } from '../engine';
import { getTake } from '../engine/core';
import { voiceLayers } from '../engine/dub';
import { PEAK_RATE, peaksOf } from '../engine/peaks';
import { clamp, fmt, fmtMs, hue } from '../lib/util';
import { IMinus, IPlus } from './icons';

/*
 * Дорожки дубля: волна каждого голоса на общей шкале времени видео.
 * Дорожку можно тянуть мышью — это тот же общий «Сдвиг», только видно, куда двигаешь.
 * Shift — в 10 раз точнее, двойной клик — сбросить, стрелки — по 10 мс.
 */
const ZOOMS = [1, 2, 4, 8, 16, 32];
const PAD = 2.2; // запас по краям: сдвиг бывает до ±2 с

type Win = { a: number; b: number };

function useFullRange(tk: TakeView): Win {
  return useMemo(() => {
    let lo = Infinity, hi = -Infinity;
    for (const t of tk.tracks) {
      lo = Math.min(lo, t.start);
      hi = Math.max(hi, t.start + (t.duration || 0), ...t.patches.map(p => p.b));
    }
    if (!isFinite(lo)) { lo = tk.t0; hi = tk.t0 + 10; }
    return { a: Math.max(0, lo - PAD), b: hi + PAD };
  }, [tk]);
}

function tickStep(span: number, px: number) {
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120];
  return steps.find(s => (s / span) * px >= 64) ?? 300;
}
const fmtTick = (t: number, step: number) => fmt(t) + (step < 1 ? ',' + Math.round((t % 1) * 10) % 10 : '');

function Lane({ takeId, t, win, theme }: { takeId: string; t: TrackView; win: Win; theme: string }) {
  const cvRef = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(0);
  const [drag, setDrag] = useState<{ x0: number; n0: number } | null>(null);
  const busy = useStore(s => !!s.exporting);
  const h = hue(t.pid);

  useEffect(() => {
    const cv = cvRef.current!;
    const ro = new ResizeObserver(() => setW(cv.clientWidth));
    ro.observe(cv);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cv = cvRef.current, tr = getTake(takeId)?.tracks[t.pid];
    if (!cv || !w) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const mid = H / 2, light = theme === 'light';
    g.fillStyle = light ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.1)';
    g.fillRect(0, mid - 0.5, W, 1);
    if (!tr?.audio) return;
    const layers = voiceLayers(tr);
    const top = Math.max(...layers.map(l => peaksOf(l.buf).max), 0.001);
    const norm = clamp(0.92 / top, 1, 8), amp = mid - 3, span = win.b - win.a;
    g.globalAlpha = t.mute ? 0.3 : 1;
    layers.forEach((l, li) => {
      const { peaks } = peaksOf(l.buf), n = peaks.length;
      g.fillStyle = li === 0 ? `hsl(${h} 70% ${light ? 52 : 64}%)` : `hsl(${h} 90% ${light ? 38 : 80}%)`;
      for (let x = 0; x < W; x++) {
        const t0 = win.a + (x / W) * span, t1 = win.a + ((x + 1) / W) * span, tm = (t0 + t1) / 2;
        if (!l.spans.some(([s, e]) => tm >= s && tm < e)) continue;
        let i0 = Math.floor((t0 - l.start) * PEAK_RATE), i1 = Math.ceil((t1 - l.start) * PEAK_RATE);
        if (i1 <= 0 || i0 >= n) continue;
        i0 = Math.max(0, i0); i1 = Math.min(n, Math.max(i1, i0 + 1));
        let m = 0;
        for (let i = i0; i < i1; i++) if (peaks[i] > m) m = peaks[i];
        const y = Math.max(0.75, Math.min(amp, m * norm * amp));
        g.fillRect(x, mid - y, 1, y * 2);
      }
      // перезаписанные куски — с рамкой, чтобы было видно, где заплатка
      if (li > 0) {
        g.strokeStyle = `hsl(${h} 90% ${light ? 38 : 80}% / .6)`;
        g.setLineDash([3, 3]);
        for (const [s, e] of l.spans) {
          const xa = ((s - win.a) / span) * W, xb = ((e - win.a) / span) * W;
          g.strokeRect(Math.round(xa) + 0.5, 1.5, Math.max(1, xb - xa), H - 3);
        }
        g.setLineDash([]);
      }
    });
    g.globalAlpha = 1;
  }, [t, win, w, theme, takeId, h]);

  const set = (v: number, final: boolean) => setMix({ takeId, pid: t.pid, k: 'nudge', v: clamp(Math.round(v), -2000, 2000) }, final);
  const msAt = (e: React.PointerEvent) => {
    const d = drag!, wpx = cvRef.current!.clientWidth || 1;
    const dt = ((e.clientX - d.x0) / wpx) * (win.b - win.a) * (e.shiftKey ? 0.1 : 1);
    return Math.round((d.n0 + dt * 1000) / 5) * 5;
  };

  return (
    <div className={`lane${t.mute ? ' muted' : ''}${drag ? ' drag' : ''}`}>
      <div className="lane-l">
        <i style={{ ['--h' as string]: h }} />
        <b>{t.name}</b>
        <output>{fmtMs(t.nudge)}</output>
      </div>
      <div className="lane-c">
        <canvas ref={cvRef} tabIndex={0} role="slider" aria-label={`Сдвиг голоса ${t.name}: тяни или стрелки`}
          aria-valuemin={-2000} aria-valuemax={2000} aria-valuenow={t.nudge} aria-valuetext={fmtMs(t.nudge)}
          onPointerDown={e => { if (busy || e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag({ x0: e.clientX, n0: t.nudge }); }}
          onPointerMove={e => { if (drag) set(msAt(e), false); }}
          onPointerUp={e => { if (drag) { set(msAt(e), true); setDrag(null); } }}
          onPointerCancel={() => setDrag(null)}
          onDoubleClick={() => set(0, true)}
          onKeyDown={e => {
            const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
            if (!d) return;
            e.preventDefault(); e.stopPropagation();
            set(t.nudge + d * (e.shiftKey ? 50 : 10), true);
          }} />
        {!t.ready && <span className="lane-note">{t.failed ? 'голос не читается' : 'обработка…'}</span>}
        {drag && <span className="lane-tip">{fmtMs(t.nudge)}</span>}
      </div>
    </div>
  );
}

export function Timeline({ tk }: { tk: TakeView }) {
  const full = useFullRange(tk);
  const theme = useStore(s => s.theme);
  const loop = useStore(s => s.loop);
  const busy = useStore(s => !!s.recTakeId || !!s.exporting || !!s.punch);
  const [zi, setZi] = useState(0);
  const [center, setCenter] = useState<number | null>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [rw, setRw] = useState(600);

  const z = ZOOMS[zi], fullSpan = full.b - full.a, span = fullSpan / z;
  const c = center ?? (full.a + full.b) / 2;
  const a = clamp(c - span / 2, full.a, full.b - span);
  const win = useMemo(() => ({ a, b: a + span }), [a, span]);
  const winRef = useRef(win);
  winRef.current = win;
  const ziRef = useRef(zi);
  ziRef.current = zi;

  useEffect(() => {
    const el = rulerRef.current!;
    const ro = new ResizeObserver(() => setRw(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // бегунок: где сейчас видео; при увеличении экран едет за ним
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const { a, b } = winRef.current, t = video.currentTime, el = headRef.current;
      if (el) {
        const inside = t >= a && t <= b;
        el.style.display = inside ? '' : 'none';
        if (inside) el.style.left = ((t - a) / (b - a)) * 100 + '%';
      }
      if (!video.paused && (t > b || t < a) && b - a < fullSpan - 0.01) setCenter(t + (b - a) * 0.35);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [fullSpan]);

  // колесо: с Ctrl/⌘ (или щипок на тачпаде) — масштаб, вбок или с Shift — прокрутка
  useEffect(() => {
    const el = bodyRef.current!;
    const onWheel = (e: WheelEvent) => {
      const { a, b } = winRef.current;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const r = el.getBoundingClientRect(), x = clamp((e.clientX - r.left - 132) / Math.max(1, r.width - 132), 0, 1);
        const at = a + x * (b - a);
        const n = clamp(ziRef.current + (e.deltaY < 0 ? 1 : -1), 0, ZOOMS.length - 1);
        if (n === ziRef.current) return;
        ziRef.current = n;
        setZi(n);
        setCenter(n === 0 ? null : at - (x - 0.5) * (fullSpan / ZOOMS[n]));
        return;
      }
      const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
      if (!dx || b - a >= fullSpan - 0.01) return;
      e.preventDefault();
      setCenter((a + b) / 2 + (dx / Math.max(1, el.clientWidth)) * (b - a));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [fullSpan]);

  const zoom = (d: number) => {
    const n = clamp(zi + d, 0, ZOOMS.length - 1);
    if (n === zi) return;
    const t = video.currentTime;
    setZi(n);
    setCenter(n === 0 ? null : t >= full.a && t <= full.b ? t : c);
  };

  const step = tickStep(span, rw);
  const ticks: number[] = [];
  for (let t = Math.ceil(win.a / step) * step; t <= win.b; t += step) ticks.push(+t.toFixed(3));
  const pct = (t: number) => ((t - win.a) / span) * 100;

  const seekAt = (clientX: number) => {
    const r = rulerRef.current!.getBoundingClientRect();
    ctl('seek', clamp(win.a + ((clientX - r.left) / r.width) * span, 0, video.duration || Infinity));
  };
  const loopOk = loop.a != null && loop.b != null && loop.b > win.a && loop.a < win.b;

  return (
    <div className="tl">
      <div className="tl-h">
        <b>Дорожки</b>
        <span className="muted">тяни голос под губы · <kbd>Shift</kbd> точнее · двойной клик — сброс</span>
        <span className="spacer" />
        <div className="zoom" role="group" aria-label="Масштаб">
          <button className="btn small ghost icon" onClick={() => zoom(-1)} disabled={zi === 0} aria-label="Уменьшить" title="Уменьшить"><IMinus size={14} /></button>
          <span className="mono">×{z}</span>
          <button className="btn small ghost icon" onClick={() => zoom(1)} disabled={zi === ZOOMS.length - 1} aria-label="Увеличить" title="Увеличить (или Ctrl + колесо)"><IPlus size={14} /></button>
        </div>
      </div>
      <div className="tl-body" ref={bodyRef}>
        <div className="tl-corner" />
        <div className={`tl-ruler${busy ? ' off' : ''}`} ref={rulerRef} title="Перемотать сюда"
          onPointerDown={e => { if (!busy) seekAt(e.clientX); }}>
          {ticks.map(t => <span key={t} style={{ left: pct(t) + '%' }}>{fmtTick(t, step)}</span>)}
        </div>
        {tk.tracks.map(t => <Lane key={t.pid} takeId={tk.id} t={t} win={win} theme={theme} />)}
        <div className="tl-over">
          {loopOk && <div className="tl-loop" style={{ left: pct(Math.max(win.a, loop.a!)) + '%', width: (pct(Math.min(win.b, loop.b!)) - pct(Math.max(win.a, loop.a!))) + '%' }} />}
          <div className="tl-head" ref={headRef} />
        </div>
      </div>
    </div>
  );
}
