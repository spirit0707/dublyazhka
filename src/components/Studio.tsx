import { useEffect } from 'react';
import { setState, toast, useStore } from '../store';
import { cancelExport, frameStep, jump, loadVideoFile, markA, markB, retryMic, setMode, setProfile, startTake, stopTake, toggleFullscreen, toggleLoop, toggleMute, togglePlay } from '../engine';
import { fmt } from '../lib/util';
import { MB } from '../lib/util';
import { Player } from './Player';
import { VoicePanel } from './VoicePanel';
import { Takes } from './Takes';
import { Mixer } from './Mixer';
import { ThemeToggle } from './ThemeToggle';
import { ICopy, IDownload, IEyeOff, IFilm, IUsers, IWave } from './icons';

function RoomCode() {
  const code = useStore(s => s.code);
  const copy = async () => {
    const text = location.origin + location.pathname + location.search + '#' + code;
    try { await navigator.clipboard.writeText(text); toast('Ссылка-приглашение скопирована'); }
    catch { toast('Код комнаты: ' + code); }
  };
  return <button className="code" onClick={copy} title="Скопировать ссылку-приглашение"><span className="muted">Комната</span><b className="mono">{code}</b><ICopy size={14} /></button>;
}

function ModeSwitch() {
  const mode = useStore(s => s.mode);
  const isHost = useStore(s => s.isHost);
  const rec = useStore(s => !!s.recTakeId);
  return (
    <div className="modes" role="group" aria-label="Режим озвучки">
      {(['live', 'blind'] as const).map(m => (
        <button key={m} data-mode={m} aria-pressed={mode === m} disabled={!isHost || rec} onClick={() => setMode(m)}>
          {m === 'live' ? <><IUsers size={15} />Вместе</> : <><IEyeOff size={15} />Слепой</>}
        </button>
      ))}
    </div>
  );
}

function MeCard() {
  const me = useStore(s => s.me);
  return (
    <section className="card">
      <h2>Ты</h2>
      <div className="me-form">
        <input className="txt" maxLength={24} value={me.name} onChange={e => setProfile('name', e.target.value)} aria-label="Имя" />
        <input className="txt" maxLength={32} value={me.role} onChange={e => setProfile('role', e.target.value)} placeholder="роль" aria-label="Роль" />
      </div>
    </section>
  );
}

function Actions() {
  const isHost = useStore(s => s.isHost);
  const rec = useStore(s => !!s.recTakeId);
  const exporting = useStore(s => !!s.exporting);
  const punch = useStore(s => !!s.punch);
  const loop = useStore(s => s.loop);
  const byLoop = loop.a != null && loop.b != null;
  return (
    <div className="actions">
      {isHost && !rec && <button className="btn rec" disabled={exporting || punch} onClick={startTake}>
        <i className="rec-dot" />{byLoop ? `Записать дубль по петле ${fmt(loop.a!)}–${fmt(loop.b!)}` : 'Записать дубль отсюда'}
      </button>}
      {isHost && rec && <button className="btn stop" onClick={stopTake}><i className="stop-sq" />Стоп</button>}
      {!isHost && <span className="muted">Запись и раскрытие запускает режиссёр</span>}
      <span className="spacer" />
      <label className="btn small outline"><IFilm size={14} />Другое видео<input type="file" accept="video/*,.mkv" hidden onChange={e => { loadVideoFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
    </div>
  );
}

function Bars() {
  const exporting = useStore(s => s.exporting);
  const files = useStore(s => s.files);
  const hidden = useStore(s => s.filesHidden);
  return <>
    {exporting && (
      <div className="bar"><span>Собираю видео с озвучкой, не переключай вкладку… <b>{exporting.progress}</b></span><span className="spacer" /><button className="btn small" onClick={cancelExport}>Отменить</button></div>
    )}
    {files.length > 0 && !hidden && (
      <div className="bar">
        <span>Готовые файлы. Если не скачалось само, нажми на файл:</span>
        <span className="row">{files.map(f => <a key={f.url} className="btn small secondary" href={f.url} download={f.name}><IDownload size={14} />{f.name} · {MB(f.size)}</a>)}</span>
        <span className="spacer" />
        <button className="btn small ghost" onClick={() => setState({ filesHidden: true })}>Скрыть</button>
      </div>
    )}
  </>;
}

function MicBar() {
  const error = useStore(s => s.mic.error);
  if (!error) return null;
  return <div className="bar micbar"><span>{error}</span><span className="spacer" /><button className="btn small destructive" onClick={retryMic}>Включить микрофон</button></div>;
}

function useHotkeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target instanceof HTMLElement ? e.target : document.body;
      if (t.closest('input:not([type=range]), textarea, select, .overlay')) return;
      // стрелки на ползунке двигают сам ползунок
      if (t.matches('input[type=range]') && e.code.startsWith('Arrow')) return;
      const map: Record<string, () => void> = {
        Space: togglePlay, KeyK: togglePlay,
        ArrowLeft: () => jump(e.shiftKey ? -1 : -5), ArrowRight: () => jump(e.shiftKey ? 1 : 5),
        KeyJ: () => jump(-10), KeyL: () => jump(10), Comma: () => frameStep(-1), Period: () => frameStep(1),
        KeyF: toggleFullscreen, KeyM: toggleMute,
        BracketLeft: markA, BracketRight: markB, KeyP: toggleLoop,
      };
      const f = map[e.code];
      if (!f) return;
      e.preventDefault();
      if (t.matches('button, input[type=range]')) t.blur();
      f();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

export function Studio() {
  const mode = useStore(s => s.mode);
  useHotkeys();
  useEffect(() => { document.body.dataset.mode = mode; }, [mode]);
  return (
    <div className="studio">
      <header className="top">
        <span className="logo"><IWave size={16} /></span>
        <div className="brand">Дубляжка</div>
        <span className="spacer" />
        <RoomCode />
        <ModeSwitch />
        <ThemeToggle />
      </header>
      <p className={`mode-note ${mode}`}>
        {mode === 'live'
          ? <><b>Вместе.</b> Все слышат друг друга вживую, а голос каждого пишется отдельно у него в браузере.</>
          : <><b>Слепой режим.</b> Никто никого не слышит. Голоса копятся «под замком» и сводятся, только когда режиссёр нажмёт «Раскрыть».</>}
      </p>
      <MicBar />
      <div className="grid">
        <div>
          <Player />
          <Actions />
          <Bars />
          <Mixer />
        </div>
        <aside className="side">
          <MeCard />
          <VoicePanel />
          <Takes />
        </aside>
      </div>
    </div>
  );
}
