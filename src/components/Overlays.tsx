import { useState } from 'react';
import { setState, useStore } from '../store';
import { becomeHost, runCalib, setLat } from '../engine';

export function Toast() {
  const t = useStore(s => s.toast);
  return <div id="toast" role="status" aria-live="polite" className={t ? 'show' : ''}>{t?.text}</div>;
}

export function WaitOverlay() {
  const waiting = useStore(s => s.waiting);
  const text = useStore(s => s.waitText);
  if (!waiting) return null;
  return (
    <div className="overlay">
      <h2>Связь с режиссёром пропала</h2>
      <p className="muted">{text}</p>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button className="btn primary" onClick={becomeHost}>Стать режиссёром самой</button>
        <button className="btn ghost" onClick={() => location.reload()}>Выйти в лобби</button>
      </div>
    </div>
  );
}

const INTRO = 'Надень наушники, в которых будешь озвучивать. Прозвучат 8 щелчков. Первые два пунктирные, чтобы поймать ритм, а начиная с третьего говори короткое «та» точно в такт каждому щелчку.';

export function CalibModal() {
  const open = useStore(s => s.calibOpen);
  const [text, setText] = useState(INTRO);
  const [beats, setBeats] = useState<number[]>([]);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  if (!open) return null;
  const close = () => { setState({ calibOpen: false }); setText(INTRO); setBeats([]); setDone(false); };
  const go = async () => {
    setRunning(true); setBeats([]);
    try {
      const ms = await runCalib(i => setBeats(b => [...b, i]));
      if (ms == null) setText('Не расслышала «та» в такт. Говори чуть громче и чётче, прямо на щелчок, и попробуй ещё раз.');
      else { setLat(ms, 'calib'); setText(`Готово: задержка ${Math.min(500, ms)} мс. Теперь твой голос будет сдвигаться на эту величину при каждой записи.`); }
    } catch (e) { setText('Что-то пошло не так: ' + (e as Error).message); }
    setRunning(false); setDone(true);
  };
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Калибровка задержки">
      <h2>Калибровка задержки</h2>
      <p className="muted">{text}</p>
      <div className="calib-dots">{Array.from({ length: 8 }, (_, i) => <i key={i} className={`${i < 2 ? 'cnt' : ''}${beats.includes(i) ? ' on' : ''}`} />)}</div>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button className="btn primary" disabled={running} onClick={go}>{done ? 'Ещё раз' : 'Начать'}</button>
        <button className="btn ghost" onClick={close}>Закрыть</button>
      </div>
    </div>
  );
}
