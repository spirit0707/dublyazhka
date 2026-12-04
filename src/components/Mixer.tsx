import { Range } from './ui';
import { setState, useStore, type TrackView } from '../store';
import { applyGains, downloadTrack, exportVideo, exportWav, saveAudioPrefs, setMix, undoPatch, watchTake } from '../engine';
import { FX } from '../engine/fx';
import { fmtMs, hue } from '../lib/util';
import { IDownload, IFilm, IPlay, ISpark } from './icons';
import { Timeline } from './Timeline';

/** Сдвиг кнопками: −50 −10 +10 +50 мс (тянуть удобнее на дорожке выше). */
function Nudge({ takeId, pid, value }: { takeId: string; pid: string; value: number }) {
  const set = (v: number) => setMix({ takeId, pid, k: 'nudge', v: Math.max(-2000, Math.min(2000, v)) }, true);
  return (
    <div className="nudge">
      <span className="lbl">Сдвиг <output>{fmtMs(value)}</output></span>
      <div className="seg">
        <button onClick={() => set(value - 50)} title="Голос раньше на 50 мс">−50</button>
        <button onClick={() => set(value - 10)} title="Голос раньше на 10 мс">−10</button>
        <button onClick={() => set(value + 10)} title="Голос позже на 10 мс">+10</button>
        <button onClick={() => set(value + 50)} title="Голос позже на 50 мс">+50</button>
      </div>
    </div>
  );
}

function TrackRow({ takeId, t }: { takeId: string; t: TrackView }) {
  const mine = useStore(s => s.me.id === t.pid);
  return (
    <div className={`mrow${t.mute ? ' is-muted' : ''}`}>
      <div className="who">
        <i style={{ ['--h' as string]: hue(t.pid) }} />
        <span className="who-n">{t.name}{mine && <span className="tag">ты</span>}</span>
        {t.patches.length > 0 && <span className="patches">перезаписано: {t.patches.length}{mine && <button className="linkbtn" onClick={() => undoPatch(takeId)}>отменить последнее</button>}</span>}
      </div>
      <label className="vol">Громкость <output>{Math.round(t.vol * 100)}%</output>
        <Range min={0} max={2} step={0.01} value={t.vol}
          onChange={e => setMix({ takeId, pid: t.pid, k: 'vol', v: +e.target.value }, false)}
          onPointerUp={e => setMix({ takeId, pid: t.pid, k: 'vol', v: +(e.target as HTMLInputElement).value }, true)} />
      </label>
      <label className="fx">Эффект
        <select className={`txt${t.fx !== 'none' ? ' on' : ''}`} value={t.fx} onChange={e => setMix({ takeId, pid: t.pid, k: 'fx', v: e.target.value }, true)}>
          {FX.map(f => <option key={f.id} value={f.id} title={f.hint}>{f.label}</option>)}
        </select>
      </label>
      <Nudge takeId={takeId} pid={t.pid} value={t.nudge} />
      <div className="row-end">
        <label className="chk" title="Выключить голос в сведении">
          <input type="checkbox" checked={t.mute} onChange={e => setMix({ takeId, pid: t.pid, k: 'mute', v: e.target.checked }, true)} />выкл
        </label>
        <button className="btn small ghost icon" onClick={() => downloadTrack(takeId, t.pid)} title="Скачать голос" aria-label={`Скачать голос ${t.name}`}><IDownload size={15} /></button>
      </div>
    </div>
  );
}

export function Mixer() {
  const tk = useStore(s => s.takes.find(t => t.id === s.selTake));
  const origUnder = useStore(s => s.origUnder);
  const exporting = useStore(s => !!s.exporting);
  if (!tk || !tk.revealed) return null;
  const shift = (v: number, final: boolean) => setMix({ takeId: tk.id, pid: '', k: 'shift', v: Math.max(-2000, Math.min(2000, v)) }, final);
  const fxCount = tk.tracks.filter(t => t.fx !== 'none').length;
  return (
    <section className="mixer">
      <div className="mix-h">
        <div>
          <h2>Микшер · Дубль {tk.n}</h2>
          <small className="muted">{tk.tracks.length} {tk.tracks.length === 1 ? 'голос' : tk.tracks.length < 5 ? 'голоса' : 'голосов'}{fxCount ? <> · <ISpark size={12} /> эффекты: {fxCount}</> : null}</small>
        </div>
        <span className="spacer" />
        <button className="btn small secondary" onClick={() => watchTake(tk.id)}><IPlay size={14} />Смотреть вместе</button>
      </div>

      {tk.tracks.length ? <Timeline key={tk.id} tk={tk} /> : <p className="muted">Голоса ещё не пришли.</p>}

      <div className="mrows">{tk.tracks.map(t => <TrackRow key={t.pid} takeId={tk.id} t={t} />)}</div>

      <div className="mix-global">
        <label>Все голоса разом <output>{fmtMs(tk.shift)}</output>
          <Range min={-2000} max={2000} step={10} value={tk.shift}
            onChange={e => shift(+e.target.value, false)}
            onPointerUp={e => shift(+(e.target as HTMLInputElement).value, true)}
            onKeyUp={e => shift(+(e.target as HTMLInputElement).value, true)} />
          <small>минус — раньше, плюс — позже</small>
        </label>
        <label>Звук серии под озвучкой <output>{Math.round(origUnder * 100)}%</output>
          <Range min={0} max={1} step={0.01} value={origUnder} onChange={e => { setState({ origUnder: +e.target.value }); applyGains(); saveAudioPrefs(); }} />
          <small>только у тебя</small>
        </label>
      </div>

      <div className="mix-f">
        <button className="btn outline" onClick={() => exportWav(tk.id)}><IDownload size={16} />Голоса (.wav)</button>
        <button className="btn primary" disabled={exporting} onClick={() => exportVideo(tk.id)}><IFilm size={16} />Видео с озвучкой</button>
        <small>Сдвиг, громкость, эффект и «выкл» общие: правка сразу появляется у всех в комнате и попадает в скачанные файлы. Видео собирается в реальном времени: фрагмент проиграется у тебя целиком (у друзей ничего не двигается), и в конце файл скачается сам.</small>
      </div>
    </section>
  );
}
