import { useEffect, useState } from 'react';
import { setState, useStore, type TakeView } from '../store';
import { deleteTake, openProject, previewSelf, punchIn, removeMine, revealTake, saveProject, watchTake } from '../engine';
import { fmt } from '../lib/util';
import { IFilm, IFolder, ISave } from './icons';

/** Кнопка, которая срабатывает со второго нажатия. */
function ConfirmButton({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3500); return () => clearTimeout(t); }, [armed]);
  return (
    <button className={`btn small ${armed ? 'danger armed' : 'ghost danger'}`} onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}>
      {armed ? confirm : label}
    </button>
  );
}

function TakeItem({ tk }: { tk: TakeView }) {
  const isHost = useStore(s => s.isHost);
  const meId = useStore(s => s.me.id);
  const active = useStore(s => s.activeTake === tk.id);
  const sel = useStore(s => s.selTake === tk.id);
  const live = useStore(s => s.recTakeId === tk.id);
  const busy = useStore(s => !!s.recTakeId || !!s.punch || !!s.exporting);
  const loopOk = useStore(s => s.loop.a != null && s.loop.b != null);
  const locked = !tk.revealed;
  const mine = tk.tracks.some(t => t.pid === meId);
  const tag = tk.mode === 'blind' ? (locked ? 'слепой · под замком' : 'слепой · раскрыт') : 'вместе';
  return (
    <li className={`take${active ? ' on' : ''}`}>
      <div className="take-h"><b>Дубль {tk.n}</b><span className={`tag ${tk.mode}`}>{tag}</span></div>
      <small>
        {live && <span className="live-txt">● идёт запись · </span>}
        с {fmt(tk.t0)} · голосов: {tk.tracks.length}{tk.tracks.length ? ' (' + tk.tracks.map(t => t.name).join(', ') + ')' : ''}
      </small>
      {!live && (
        <div className="take-b">
          {locked && isHost && <button className="btn small blind" onClick={() => revealTake(tk.id)}>Раскрыть</button>}
          {!locked && <button className="btn small secondary" onClick={() => watchTake(tk.id)}>Смотреть вместе</button>}
          {!locked && <button className="btn small ghost" onClick={() => setState({ selTake: sel ? null : tk.id })}>{sel ? 'Скрыть микшер' : 'Микшер'}</button>}
          {locked && mine && <button className="btn small ghost" onClick={() => previewSelf(tk.id)}>Свой голос</button>}
          {mine && <button className="btn small ghost" disabled={busy} onClick={() => punchIn(tk.id)}
            title={loopOk ? 'Перезаписать свой голос только внутри петли' : 'Сначала отметь реплику петлёй: [ и ]'}>Перезаписать реплику</button>}
          {isHost && <ConfirmButton label="Удалить дубль" confirm="Точно удалить у всех?" onConfirm={() => deleteTake(tk.id)} />}
          {!isHost && mine && <ConfirmButton label="Убрать мой голос" confirm="Точно убрать?" onConfirm={() => removeMine(tk.id)} />}
        </div>
      )}
    </li>
  );
}

export function Takes() {
  const takes = useStore(s => s.takes);
  return (
    <section className="card">
      <div className="card-h"><span className="card-i"><IFilm size={15} /></span><h2>Дубли</h2>{takes.length > 0 && <span className="count-badge">{takes.length}</span>}</div>
      {takes.length
        ? <ol className="takes">{[...takes].reverse().map(tk => <TakeItem key={tk.id} tk={tk} />)}</ol>
        : <p className="muted" style={{ margin: 0 }}>Пока ни одного. Режиссёр ставит серию на нужное место и жмёт «Записать дубль»: у всех пойдёт отсчёт 3-2-1.</p>}
      <div className="proj">
        <button className="btn small outline" onClick={saveProject}><ISave size={14} />Сохранить файлом</button>
        <label className="btn small outline"><IFolder size={14} />Открыть проект<input type="file" accept=".dublyazhka" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) openProject(f); }} /></label>
      </div>
      <small className="muted proj-note">Дубли сами сохраняются в браузере и вернутся, если зайти в эту комнату снова.</small>
    </section>
  );
}
