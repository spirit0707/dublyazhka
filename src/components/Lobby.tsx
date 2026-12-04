import { useEffect, useState } from 'react';
import { setState, useStore } from '../store';
import { forgetRoom, lobbyGo, refreshRecent } from '../engine';
import { wakeServer } from '../config';
import { lsGet, takesWord } from '../lib/util';
import { ThemeToggle } from './ThemeToggle';
import { IArrow, IEyeOff, IFilm, IHeadset, IUsers, IWave } from './icons';

const hashCode = location.hash.replace('#', '').toUpperCase();

/** Витрина справа: «живое» окно студии — видео, лампа REC и дорожки голосов. Чисто декоративное. */
function StudioPreview() {
  const voices = [
    { name: 'Аня', role: 'Рейчел', h: 28, bars: [3, 6, 9, 5, 8, 12, 7, 4, 9, 13, 8, 5, 3, 7, 10, 6] },
    { name: 'Миша', role: 'Росс', h: 265, bars: [2, 3, 2, 5, 9, 11, 8, 10, 6, 3, 2, 4, 8, 12, 9, 4] },
    { name: 'Лёша', role: 'Джоуи', h: 150, bars: [6, 10, 7, 3, 2, 2, 4, 7, 11, 9, 5, 8, 6, 3, 5, 9] },
  ];
  return (
    <div className="preview" aria-hidden="true">
      <div className="pv-top">
        <span className="pv-dots"><i /><i /><i /></span>
        <span className="pv-room">Комната <b>KXQRT</b></span>
        <span className="pv-live"><i />REC 00:14</span>
      </div>
      <div className="pv-screen">
        <div className="pv-sub">— Мы были в перерыве!</div>
        <div className="pv-bar"><span /></div>
      </div>
      <ul className="pv-tracks">
        {voices.map((v, i) => (
          <li key={v.name} style={{ ['--h' as string]: v.h }}>
            <span className={`pv-av${i === 0 ? ' talk' : ''}`}>{v.name[0]}</span>
            <span className="pv-who"><b>{v.name}</b><small>{v.role}</small></span>
            <span className="pv-wave">{v.bars.map((b, j) => <i key={j} style={{ height: b * 2 + 'px', animationDelay: (j * 70 + i * 130) + 'ms' }} />)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RecentRooms() {
  const recent = useStore(s => s.recent);
  const busy = useStore(s => s.lobbyBusy);
  const [armed, setArmed] = useState<string | null>(null);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(null), 3500); return () => clearTimeout(t); }, [armed]);
  if (!recent.length) return null;
  const when = (t: number) => new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <section className="card recent">
      <div className="card-h"><h2>Твои комнаты</h2><span className="muted">{recent.length}</span></div>
      <ul>
        {recent.map(r => (
          <li key={r.code}>
            <div><b className="mono">{r.code}</b><small>{r.takes} {takesWord(r.takes)} · {when(r.at)}{r.host ? ' · ты режиссёр' : ''}{r.video ? ' · ' + r.video : ''}</small></div>
            <button className="btn small secondary" disabled={busy} onClick={() => lobbyGo('open', r.code)}>Открыть</button>
            <button className={`btn small ${armed === r.code ? 'danger armed' : 'ghost danger'}`} onClick={() => { if (armed === r.code) { setArmed(null); forgetRoom(r.code); } else setArmed(r.code); }}>
              {armed === r.code ? 'Точно стереть дубли?' : 'Забыть'}
            </button>
          </li>
        ))}
      </ul>
      <small className="muted">Дубли хранятся в этом браузере и возвращаются, когда открываешь комнату снова. Safari может стереть их, если долго не заходить, поэтому важные сессии сохраняй файлом проекта.</small>
    </section>
  );
}

export function Lobby() {
  const me = useStore(s => s.me);
  const err = useStore(s => s.lobbyError);
  const busy = useStore(s => s.lobbyBusy);
  const reclaim = useStore(s => s.reclaimCode);
  const [code, setCode] = useState(/^[A-Z]{5}$/.test(hashCode) ? hashCode : '');

  useEffect(() => {
    wakeServer();
    refreshRecent();
    if (hashCode && lsGet('dz-hosted', '') === hashCode) setState({ reclaimCode: hashCode });
  }, []);

  const setMe = (k: 'name' | 'role', v: string) => setState(s => ({ me: { ...s.me, [k]: v } }));
  return (
    <main className="lobby">
      <nav className="lnav">
        <span className="logo"><IWave size={18} /></span>
        <span className="brand">Дубляжка</span>
        <span className="spacer" />
        <span className="badge outline"><i className="dot" />Без регистрации</span>
        <ThemeToggle />
      </nav>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow"><IHeadset size={14} />Совместная озвучка в браузере</span>
          <h1>Озвучивайте сериалы <em>вместе</em></h1>
          <p className="lead">У всех одна серия, каждый говорит за своего персонажа. А в слепом режиме никто не слышит остальных, пока режиссёр не нажмёт «Раскрыть».</p>
          <form className="card join" autoComplete="off" onSubmit={e => { e.preventDefault(); lobbyGo(code ? 'join' : 'create', code); }}>
            <div className="fields">
              <label>Как тебя зовут<input className="txt" maxLength={24} value={me.name} onChange={e => setMe('name', e.target.value)} placeholder="Имя" required /></label>
              <label><span>Кого озвучиваешь <em>необязательно</em></span><input className="txt" maxLength={32} value={me.role} onChange={e => setMe('role', e.target.value)} placeholder="например, Шелдон" /></label>
            </div>
            <button type="button" className="btn primary wide" disabled={busy} onClick={() => lobbyGo('create')}>{busy ? 'Подключаюсь…' : 'Создать комнату'}<IArrow /></button>
            <div className="or">или войти по коду</div>
            <div className="row nowrap">
              <input className="txt code-input" maxLength={5} placeholder="КОД" autoCapitalize="characters" aria-label="Код комнаты" value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
              <button type="button" className="btn outline" disabled={busy} onClick={() => lobbyGo('join', code)}>Войти</button>
            </div>
            {err && <p className="err" role="alert">{err}</p>}
            {reclaim && <button type="button" className="btn secondary wide" disabled={busy} onClick={() => lobbyGo('reclaim', reclaim)}>Вернуться режиссёром в комнату {reclaim}</button>}
          </form>
        </div>
        <StudioPreview />
      </section>
      <RecentRooms />
      <section className="how">
        <div><span className="how-i"><IFilm size={18} /></span><b>Скачайте одну серию</b><p>У каждого должен быть одинаковый видеофайл. По сети он не передаётся, идут только команды и ваши голоса.</p></div>
        <div><span className="how-i"><IUsers size={18} /></span><b>Соберитесь в комнате</b><p>Создатель комнаты становится режиссёром. Друзьям нужен код или ссылка. Наденьте наушники, чтобы звук серии не попадал в микрофон.</p></div>
        <div><span className="how-i"><IEyeOff size={18} /></span><b>Пишите дубли</b><p>«Вместе»: все слышат друг друга вживую. «Слепой»: каждый говорит в тишине, а голоса сводятся только при раскрытии.</p></div>
      </section>
    </main>
  );
}
