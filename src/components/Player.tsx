import { Range } from './ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, setState } from '../store';
import { applyGains, cancelPunch, clearLoop, ctl, dubOff, dur, jump, loadVideoFile, markA, markB, registerPlayer, saveAudioPrefs, tStart, toggleFullscreen, toggleLoop, togglePlay, video } from '../engine';
import { getTake } from '../engine/core';
import { fmt } from '../lib/util';
import { IBack, IClose, IFilm, IFull, IFwd, IKeys, ILoop, IPause, IPlay, IVol } from './icons';

type Flash = { kind: 'play' | 'pause' | 'back' | 'fwd'; id: number } | null;

/** Плеер в духе YouTube: кнопки поверх видео, прячутся, пока смотришь; полоса с превью времени и метками дублей. */
export function Player() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const loaded = useStore(s => s.video.loaded);
  const countdown = useStore(s => s.countdown);
  const recTakeId = useStore(s => s.recTakeId);
  const recPlayedAt = useStore(s => s.recPlayedAt);
  const exporting = useStore(s => s.exporting);
  const takes = useStore(s => s.takes);
  const activeTake = useStore(s => s.activeTake);
  const volume = useStore(s => s.volume);
  const loop = useStore(s => s.loop);
  const punch = useStore(s => s.punch);
  const busy = !!recTakeId || !!exporting || !!punch;

  const [paused, setPaused] = useState(video.paused);
  const [t, setT] = useState(video.currentTime);
  const [d, setD] = useState(dur());
  const [showUi, setShowUi] = useState(true);
  const [scrub, setScrub] = useState<number | null>(null);
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null);
  const [flash, setFlash] = useState<Flash>(null);
  const [fs, setFs] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [loopOpen, setLoopOpen] = useState(false);
  const [recTime, setRecTime] = useState(0);
  const lastVol = useRef(volume || 1);
  const hideT = useRef<ReturnType<typeof setTimeout>>(undefined);
  const overUi = useRef(false);
  const clickT = useRef<ReturnType<typeof setTimeout>>(undefined);

  // видеоэлемент один на всё приложение: подключаем его в плеер
  useEffect(() => {
    const wrap = wrapRef.current!;
    hostRef.current!.appendChild(video); // React этот узел не трогает
    registerPlayer(wrap);
    const sync = () => { setPaused(video.paused); setD(dur()); setT(video.currentTime); };
    const evs = ['play', 'pause', 'loadedmetadata', 'durationchange', 'seeked', 'timeupdate'];
    evs.forEach(e => video.addEventListener(e, sync));
    const onFs = () => setFs(!!(document.fullscreenElement || document.webkitFullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    let raf = 0;
    const loop = () => { if (!video.paused) setT(video.currentTime); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => {
      evs.forEach(e => video.removeEventListener(e, sync));
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('webkitfullscreenchange', onFs);
      cancelAnimationFrame(raf);
      registerPlayer(null);
    };
  }, []);

  // таймер записи
  useEffect(() => {
    if (!recTakeId) { setRecTime(0); return; }
    const iv = setInterval(() => setRecTime(recPlayedAt ? (performance.now() - recPlayedAt) / 1000 : 0), 250);
    return () => clearInterval(iv);
  }, [recTakeId, recPlayedAt]);

  // автоскрытие кнопок
  const poke = () => {
    setShowUi(true);
    clearTimeout(hideT.current);
    hideT.current = setTimeout(() => { if (!video.paused && !overUi.current) setShowUi(false); }, 2600);
  };
  useEffect(() => { if (paused) { setShowUi(true); clearTimeout(hideT.current); } else poke(); }, [paused]);

  const doFlash = (kind: NonNullable<Flash>['kind']) => setFlash({ kind, id: Date.now() });
  const play = () => { if (busy || !loaded) return; doFlash(video.paused ? 'play' : 'pause'); togglePlay(); };

  // клик — пауза, двойной клик: слева −10 с, справа +10 с, в центре — полный экран
  const onStageClick = (e: React.MouseEvent) => {
    if (e.detail === 2) {
      clearTimeout(clickT.current);
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
      if (x < 0.3 && !busy) { jump(-10); doFlash('back'); }
      else if (x > 0.7 && !busy) { jump(10); doFlash('fwd'); }
      else toggleFullscreen();
      return;
    }
    clearTimeout(clickT.current);
    clickT.current = setTimeout(play, 220);
  };

  const ratioAt = (clientX: number) => {
    const r = barRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width));
  };
  const onBarDown = (e: React.PointerEvent) => {
    if (busy || !d) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setScrub(ratioAt(e.clientX) * d);
  };
  const onBarMove = (e: React.PointerEvent) => {
    if (!d) return;
    const r = barRef.current!.getBoundingClientRect(), ratio = ratioAt(e.clientX);
    setHover({ x: ratio * r.width, t: ratio * d });
    if (scrub != null) setScrub(ratio * d);
  };
  const onBarUp = () => { if (scrub != null) { ctl('seek', scrub); setT(scrub); setScrub(null); } };

  const setVol = (v: number) => { setState({ volume: v }); applyGains(); saveAudioPrefs(); if (v > 0) lastVol.current = v; };
  const toggleVolMute = () => setVol(volume > 0 ? 0 : lastVol.current || 1);

  const shown = scrub ?? t;
  const pct = d ? (shown / d) * 100 : 0;
  const marks = useMemo(() => {
    if (!d) return [];
    return takes.map(tk => {
      const real = getTake(tk.id);
      const trs = real ? Object.values(real.tracks).filter(x => x.audio) : [];
      const end = trs.length ? Math.max(...trs.map(x => tStart(x) + x.audio!.duration)) : tk.t0 + 5;
      return { id: tk.id, n: tk.n, locked: !tk.revealed, left: (Math.max(0, tk.t0) / d) * 100, width: Math.max(0.4, ((Math.min(d, end) - Math.max(0, tk.t0)) / d) * 100) };
    });
  }, [takes, d]);
  const activeN = takes.find(x => x.id === activeTake)?.n;
  const ui = showUi || paused || !loaded || keysOpen || loopOpen;
  const loopOk = loop.a != null && loop.b != null;

  return (
    <div ref={wrapRef} className={`player${recTakeId || punch?.phase === 'rec' ? ' onair' : ''}${ui ? '' : ' hide-ui'}`} onMouseMove={poke} onMouseLeave={() => { if (!video.paused) setShowUi(false); }}>
      <div ref={hostRef} className="vhost" />
      <div className="hit" onClick={onStageClick} />

      {!loaded && (
        <div className="empty">
          <span className="empty-i"><IFilm size={22} /></span>
          <h2>Выбери файл серии</h2>
          <p>У всех в комнате должен быть один и тот же файл. Лучше всего MP4 или WebM.</p>
          <label className="btn primary">Открыть видео<input type="file" accept="video/*,.mkv" hidden onChange={e => { loadVideoFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
        </div>
      )}

      {flash && <div key={flash.id} className={`flash${flash.kind === 'back' ? ' side-l' : flash.kind === 'fwd' ? ' side-r' : ''}`}>
        {flash.kind === 'play' ? <IPlay size={34} /> : flash.kind === 'pause' ? <IPause size={34} /> : flash.kind === 'back' ? <IBack size={34} /> : <IFwd size={34} />}
      </div>}

      {recTakeId && <div className="rec-badge"><i />REC <span>{fmt(recTime)}</span></div>}
      {punch && (
        <div className="rec-badge punch-badge"><i />ПЕРЕЗАПИСЬ <span>{fmt(punch.a)} – {fmt(punch.b)}</span>
          <button onClick={cancelPunch} aria-label="Отменить перезапись" title="Отменить"><IClose size={14} /></button>
        </div>
      )}
      {activeN && !recTakeId && !exporting && !punch && (
        <div className="top-chips"><span className="chip">Озвучка · Дубль {activeN}<button onClick={dubOff} title="Оригинал без озвучки" aria-label="Выключить озвучку"><IClose size={14} /></button></span></div>
      )}

      {countdown && <div className="count"><span>{countdown.label}</span><b>{countdown.n}</b></div>}

      {loaded && <>
        <div className="shade" />
        <div className="controls" onMouseEnter={() => { overUi.current = true; }} onMouseLeave={() => { overUi.current = false; }}>
          <div ref={barRef} className={`progress${scrub != null ? ' drag' : ''}`}
            onPointerDown={onBarDown} onPointerMove={onBarMove} onPointerUp={onBarUp} onPointerCancel={() => setScrub(null)} onPointerLeave={() => setHover(null)}
            role="slider" aria-label="Позиция" aria-valuemin={0} aria-valuemax={Math.round(d)} aria-valuenow={Math.round(shown)} tabIndex={-1}>
            <div className="rail">
              {loopOk && <div className={`loopband${loop.on ? ' on' : ''}`} style={{ left: (loop.a! / (d || 1)) * 100 + '%', width: ((loop.b! - loop.a!) / (d || 1)) * 100 + '%' }} />}
              {loop.a != null && !loopOk && <div className="loopflag" style={{ left: (loop.a / (d || 1)) * 100 + '%' }} />}
              <div className="fill" style={{ width: pct + '%' }} />
              {marks.map(m => <span key={m.id} className={`mark${m.locked ? ' locked' : ''}`} style={{ left: m.left + '%', width: m.width + '%' }} title={`Дубль ${m.n}`} />)}
              <div className="knob" style={{ left: pct + '%' }} />
            </div>
            {hover && <div className="tip" style={{ left: hover.x }}>{fmt(scrub ?? hover.t)}</div>}
          </div>
          <div className="ctrl-row">
            <button className="ctrl" onClick={play} disabled={busy} aria-label={paused ? 'Играть (пробел)' : 'Пауза (пробел)'} title={paused ? 'Играть (пробел)' : 'Пауза (пробел)'}>
              {paused ? <IPlay /> : <IPause />}
            </button>
            <button className="ctrl" onClick={() => { jump(-10); doFlash('back'); }} disabled={busy} aria-label="Назад 10 секунд (J)" title="Назад 10 с (J)"><IBack /><span className="n">10</span></button>
            <button className="ctrl" onClick={() => { jump(10); doFlash('fwd'); }} disabled={busy} aria-label="Вперёд 10 секунд (L)" title="Вперёд 10 с (L)"><IFwd /><span className="n">10</span></button>
            <div className="vol-wrap">
              <button className="ctrl" onClick={toggleVolMute} aria-label="Звук серии" title="Звук серии у тебя"><IVol level={volume === 0 ? 0 : volume < 0.5 ? 0.5 : 1} /></button>
              <Range min={0} max={1} step={0.01} value={volume} onChange={e => setVol(+e.target.value)} aria-label="Громкость серии" />
            </div>
            <span className="time">{fmt(shown)} <span>/ {fmt(d)}</span></span>
            <span className="spacer" />
            {loopOk && <button className={`chip loop-chip${loop.on ? ' on' : ''}`} onClick={toggleLoop} title="Петля по кругу (P)">{fmt(loop.a!)} – {fmt(loop.b!)}</button>}
            <button className={`ctrl${loop.on ? ' lit' : ''}`} onClick={() => { setLoopOpen(v => !v); setKeysOpen(false); }} aria-expanded={loopOpen} aria-label="Петля сцены" title="Петля сцены"><ILoop /></button>
            <button className="ctrl ctrl-keys" onClick={() => { setKeysOpen(v => !v); setLoopOpen(false); }} aria-label="Горячие клавиши" title="Горячие клавиши"><IKeys /></button>
            <button className="ctrl" onClick={toggleFullscreen} aria-label="Полный экран (F)" title="Полный экран (F)"><IFull on={fs} /></button>
          </div>
        </div>
        {loopOpen && (
          <div className="loop-panel" onMouseEnter={() => { overUi.current = true; }}>
            <b>Петля сцены</b>
            <div className="lp-row"><span className="lp-k">A</span><span className="lp-t">{loop.a != null ? fmt(loop.a) : '—'}</span><button className="btn small" disabled={busy} onClick={markA}>Отметить начало</button></div>
            <div className="lp-row"><span className="lp-k">B</span><span className="lp-t">{loop.b != null ? fmt(loop.b) : '—'}</span><button className="btn small" disabled={busy} onClick={markB}>Отметить конец</button></div>
            <div className="lp-row">
              <label className="chk"><input type="checkbox" checked={loop.on} disabled={!loopOk} onChange={toggleLoop} />Повторять по кругу</label>
              <span className="spacer" />
              <button className="btn small ghost" disabled={loop.a == null} onClick={clearLoop}>Сбросить</button>
            </div>
            <small>Петля общая для комнаты. С ней режиссёр пишет дубль ровно этой сцены, а ты можешь перезаписать в дубле только эту реплику. Клавиши: <kbd>[</kbd> начало, <kbd>]</kbd> конец, <kbd>P</kbd> по кругу.</small>
          </div>
        )}
        {keysOpen && (
          <div className="keys-help" onClick={() => setKeysOpen(false)}>
            <div><kbd>Пробел</kbd> или <kbd>K</kbd> пауза</div>
            <div><kbd>←</kbd><kbd>→</kbd> 5 секунд, с <kbd>Shift</kbd> — 1 секунда</div>
            <div><kbd>J</kbd><kbd>L</kbd> 10 секунд</div>
            <div><kbd>,</kbd><kbd>.</kbd> кадр назад и вперёд</div>
            <div><kbd>[</kbd><kbd>]</kbd> начало и конец петли · <kbd>P</kbd> по кругу</div>
            <div><kbd>F</kbd> полный экран · <kbd>M</kbd> микрофон</div>
            <div>Двойной клик слева или справа — ±10 с</div>
          </div>
        )}
      </>}
    </div>
  );
}
