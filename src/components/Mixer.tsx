import { Range } from './ui';
import { setState, useStore, type TrackView } from '../store';
import { applyGains, downloadTrack, exportVideo, exportWav, saveAudioPrefs, setMix, undoPatch, watchTake } from '../engine';
import type { MixKey } from '../engine/takes';
import { fmtMs, hue } from '../lib/util';
import { IDownload, IFilm } from './icons';

function Shift({ takeId, pid, k, label, value }: { takeId: string; pid: string; k: MixKey; label: string; value: number }) {
  const step = (d: number) => setMix({ takeId, pid, k, v: Math.max(-2000, Math.min(2000, value + d)) }, true);
  return <>
    <label>{label} <output>{fmtMs(value)}</output>
      <Range min={-2000} max={2000} step={10} value={value}
        onChange={e => setMix({ takeId, pid, k, v: +e.target.value }, false)}
        onPointerUp={e => setMix({ takeId, pid, k, v: +(e.target as HTMLInputElement).value }, true)}
        onKeyUp={e => setMix({ takeId, pid, k, v: +(e.target as HTMLInputElement).value }, true)} />
    </label>
    <div className="steps">
      <button className="btn small ghost" onClick={() => step(-50)} title="Голос раньше">−50</button>
      <button className="btn small ghost" onClick={() => step(50)} title="Голос позже">+50</button>
    </div>
  </>;
}

function TrackRow({ takeId, t }: { takeId: string; t: TrackView }) {
  const mine = useStore(s => s.me.id === t.pid);
  return (
    <div className="mrow">
      <div className="who"><i style={{ ['--h' as string]: hue(t.pid) }} />{t.name}{!t.ready && <span className="muted">{t.failed ? ' не читается' : ' обработка…'}</span>}
        {t.patches.length > 0 && <span className="patches">перезаписано: {t.patches.length}{mine && <button className="linkbtn" onClick={() => undoPatch(takeId)}>отменить последнее</button>}</span>}
      </div>
      <label>Громкость
        <Range min={0} max={2} step={0.01} value={t.vol}
          onChange={e => setMix({ takeId, pid: t.pid, k: 'vol', v: +e.target.value }, false)}
          onPointerUp={e => setMix({ takeId, pid: t.pid, k: 'vol', v: +(e.target as HTMLInputElement).value }, true)} />
      </label>
      <Shift takeId={takeId} pid={t.pid} k="nudge" label="Сдвиг" value={t.nudge} />
      <label className="chk"><input type="checkbox" checked={t.mute} onChange={e => setMix({ takeId, pid: t.pid, k: 'mute', v: e.target.checked }, true)} />выкл</label>
      <button className="btn small ghost icon" onClick={() => downloadTrack(takeId, t.pid)} title="Скачать голос" aria-label={`Скачать голос ${t.name}`}><IDownload size={15} /></button>
    </div>
  );
}

export function Mixer() {
  const tk = useStore(s => s.takes.find(t => t.id === s.selTake));
  const origUnder = useStore(s => s.origUnder);
  const exporting = useStore(s => !!s.exporting);
  if (!tk || !tk.revealed) return null;
  return (
    <section className="mixer">
      <div className="mix-h"><h2>Микшер · Дубль {tk.n}</h2><button className="btn small secondary" onClick={() => watchTake(tk.id)}>Смотреть вместе</button></div>
      <div className="mrow orig">
        <div className="who">Звук серии под озвучкой</div>
        <label>Громкость оригинала, только у тебя <output>{Math.round(origUnder * 100)}%</output>
          <Range min={0} max={1} step={0.01} value={origUnder} onChange={e => { setState({ origUnder: +e.target.value }); applyGains(); saveAudioPrefs(); }} />
        </label>
      </div>
      <div className="mrow all"><div className="who">Все голоса разом</div><Shift takeId={tk.id} pid="" k="shift" label="Сдвиг всех голосов (минус — раньше)" value={tk.shift} /></div>
      {tk.tracks.length ? tk.tracks.map(t => <TrackRow key={t.pid} takeId={tk.id} t={t} />) : <p className="muted">Голоса ещё не пришли.</p>}
      <div className="mix-f">
        <button className="btn outline" onClick={() => exportWav(tk.id)}><IDownload size={16} />Голоса (.wav)</button>
        <button className="btn primary" disabled={exporting} onClick={() => exportVideo(tk.id)}><IFilm size={16} />Видео с озвучкой</button>
        <small>Сдвиг, громкость и «выкл» общие: правка сразу появляется у всех в комнате и попадает в скачанные файлы. Если голос опаздывает за губами, жми «−50» или тяни влево. Видео собирается в реальном времени: фрагмент проиграется у тебя целиком (у друзей ничего не двигается), и в конце файл скачается сам.</small>
      </div>
    </section>
  );
}
