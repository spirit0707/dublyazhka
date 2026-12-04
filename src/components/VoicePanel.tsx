import { useEffect, useRef, useState } from 'react';
import { setState, useStore, type Person } from '../store';
import { applyGains, micLevel, saveAudioPrefs, setLat, setPeerVolume, switchMic, toggleDeafen, toggleMute, togglePeerMute } from '../engine';
import { fmt, hue } from '../lib/util';
import { IGear, IHead, IMic, ISpeaker } from './icons';

const STATUS: Record<string, string> = { rec: '● пишет', sending: 'отправляет…', sent: 'голос готов' };

function Avatar({ p, talking }: { p: Person; talking: boolean }) {
  return (
    <span className={`av${talking ? ' talk' : ''}`} style={{ ['--h' as string]: hue(p.id) }}>
      {(p.name || '?')[0].toUpperCase()}
      {p.micMuted && <span className="mic-off" title="Микрофон выключен"><IMic off size={12} /></span>}
    </span>
  );
}

function PersonRow({ p }: { p: Person }) {
  const me = useStore(s => s.me.id);
  const mode = useStore(s => s.mode);
  const talking = useStore(s => !!s.speaking[p.id]);
  const hostDur = useStore(s => s.roster.find(x => x.host)?.dur);
  const vol = useStore(s => s.peerVol[p.name] ?? 1);
  const muted = useStore(s => !!s.peerMuted[p.name]);
  const isMe = p.id === me;
  const mism = p.hasVideo && hostDur && !p.host && Math.abs((p.dur || 0) - hostDur) > 1.5;
  return (
    <li className="person">
      <Avatar p={p} talking={talking && !p.micMuted} />
      <div>
        <b>{p.name}</b>{p.host && <span className="tag">режиссёр</span>}{isMe && <span className="tag">ты</span>}
        <small>
          {p.role ? p.role + ' · ' : ''}
          {p.hasVideo ? (mism ? <span className="warn">другой файл? {fmt(p.dur || 0)}</span> : 'видео ' + fmt(p.dur || 0)) : <span className="warn">нет видео</span>}
          {p.mic === false && <> · <span className="warn">без микрофона</span></>}
          {!!p.ping && <> · <span className={p.ping > 150 ? 'warn' : ''}>пинг {p.ping} мс</span></>}
          {p.relay && <> · <span className="warn">через сервер</span></>}
        </small>
      </div>
      <span className={`st st-${p.rec || 'idle'}`}>{STATUS[p.rec || ''] || ''}</span>
      {!isMe && mode === 'live' && (
        <div className="pvol">
          <button className={`icon-btn${muted ? ' off' : ''}`} onClick={() => togglePeerMute(p.name)} aria-label={muted ? `Включить звук ${p.name}` : `Заглушить ${p.name}`} title={muted ? 'Включить у себя' : 'Заглушить у себя'}>
            <ISpeaker off={muted} size={18} />
          </button>
          <input type="range" min={0} max={2} step={0.05} value={vol} disabled={muted} onChange={e => setPeerVolume(p.name, +e.target.value)} aria-label={`Громкость ${p.name}`} />
          <output>{Math.round(vol * 100)}%</output>
        </div>
      )}
    </li>
  );
}

function MicMeter() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => { if (ref.current) ref.current.style.width = Math.min(100, micLevel() * 4) + '%'; raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div className="meter"><i ref={ref} /></div>;
}

function VoiceSettings() {
  const mic = useStore(s => s.mic);
  const friendsVol = useStore(s => s.friendsVol);
  const dubVol = useStore(s => s.dubVol);
  const lat = useStore(s => s.lat);
  const latSrc = useStore(s => s.latSrc);
  const set = (patch: Partial<{ friendsVol: number; dubVol: number }>) => { setState(patch); applyGains(); saveAudioPrefs(); };
  return (
    <div className="vset">
      <label>Микрофон
        <select className="txt" value={mic.deviceId} onChange={e => switchMic(e.target.value)} disabled={!mic.devices.length}>
          {!mic.devices.length && <option value="">Нет доступа к микрофону</option>}
          {mic.devices.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
        </select>
      </label>
      <label>Голоса друзей <output>{Math.round(friendsVol * 100)}%</output>
        <input type="range" min={0} max={2} step={0.05} value={friendsVol} onChange={e => set({ friendsVol: +e.target.value })} />
      </label>
      <label>Озвучка при просмотре дублей <output>{Math.round(dubVol * 100)}%</output>
        <input type="range" min={0} max={2} step={0.05} value={dubVol} onChange={e => set({ dubVol: +e.target.value })} />
      </label>
      <label>Задержка звука в наушниках <output>{lat} мс</output>
        <input type="range" min={0} max={500} step={5} value={lat} onChange={e => setLat(+e.target.value, 'manual')} />
      </label>
      <div className="row" style={{ alignItems: 'center' }}>
        <button className="btn small" onClick={() => setState({ calibOpen: true })}>Откалибровать</button>
        <span className="muted">{{ auto: 'определено автоматически', calib: 'по калибровке', manual: 'вручную' }[latSrc]}</span>
      </div>
      <small>Задержка действует на новые дубли: на эту величину твой голос сдвигается раньше. Bluetooth-наушники обычно опаздывают на 150–300 мс. Громкость друзей и озвучки — только у тебя.</small>
    </div>
  );
}

/** Голосовой канал как в Discord: кто говорит, громкость каждого, свой микрофон и «заглушить всех». */
export function VoicePanel() {
  const roster = useStore(s => s.roster);
  const meId = useStore(s => s.me.id);
  const me = useStore(s => s.me);
  const mode = useStore(s => s.mode);
  const mic = useStore(s => s.mic);
  const deafened = useStore(s => s.deafened);
  const talking = useStore(s => !!s.speaking[meId]);
  const [open, setOpen] = useState(false);
  const meP: Person = roster.find(p => p.id === meId) || { id: meId, name: me.name, micMuted: mic.muted };
  return (
    <section className="card voice">
      <h2>Голосовой канал <small>{mode === 'live' ? 'все слышат друг друга' : 'слепой режим'}</small></h2>
      <ul className="people">{roster.map(p => <PersonRow key={p.id} p={p} />)}</ul>
      {mode === 'blind' && <p className="blind-note">В слепом режиме живого звука нет: никто никого не слышит до раскрытия.</p>}
      <div className="userbar">
        <Avatar p={{ ...meP, micMuted: mic.muted }} talking={talking && !mic.muted} />
        <div className="who">
          <b>{me.name || 'Ты'}</b>
          <small>{!mic.ok ? 'без микрофона' : mic.muted ? 'микрофон выключен' : deafened ? 'никого не слышишь' : 'в эфире'}</small>
          <MicMeter />
        </div>
        <button className={`icon-btn${mic.muted ? ' off' : ''}`} onClick={toggleMute} disabled={!mic.ok} aria-pressed={mic.muted} aria-label={mic.muted ? 'Включить микрофон (M)' : 'Выключить микрофон (M)'} title={mic.muted ? 'Включить микрофон (M)' : 'Выключить микрофон (M)'}>
          <IMic off={mic.muted} size={20} />
        </button>
        <button className={`icon-btn${deafened ? ' off' : ''}`} onClick={toggleDeafen} aria-pressed={deafened} aria-label={deafened ? 'Снова слышать всех' : 'Заглушить всех'} title={deafened ? 'Снова слышать всех' : 'Заглушить всех'}>
          <IHead off={deafened} size={20} />
        </button>
        <button className="icon-btn" onClick={() => setOpen(v => !v)} aria-expanded={open} aria-label="Настройки голоса" title="Настройки голоса"><IGear size={20} /></button>
      </div>
      {open && <VoiceSettings />}
    </section>
  );
}
