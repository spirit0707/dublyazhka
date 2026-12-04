import { useEffect, useState } from 'react';
import { setState, useStore } from '../store';
import { forgetRoom, lobbyGo, refreshRecent } from '../engine';
import { wakeServer } from '../config';
import { lsGet, takesWord } from '../lib/util';

const hashCode = location.hash.replace('#', '').toUpperCase();

function HeroArt() {
  return (
    <svg className="hero-art" viewBox="0 0 400 420" role="img" aria-label="Микрофон под лампой «Запись»">
      <defs>
        <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#ff3d3d" stopOpacity=".55" /><stop offset="1" stopColor="#ff3d3d" stopOpacity="0" /></radialGradient>
        <linearGradient id="micg" x1="0" x2="1"><stop offset="0" stopColor="#4a3a58" /><stop offset=".45" stopColor="#cfc3d9" /><stop offset="1" stopColor="#3a2c47" /></linearGradient>
        <linearGradient id="stand" x1="0" x2="1"><stop offset="0" stopColor="#2a1e36" /><stop offset=".5" stopColor="#6b5a7a" /><stop offset="1" stopColor="#2a1e36" /></linearGradient>
      </defs>
      <ellipse cx="200" cy="70" rx="190" ry="90" fill="url(#glow)" />
      <rect x="95" y="34" width="210" height="64" rx="14" fill="#2b0d12" stroke="#ff3d3d" strokeWidth="3" />
      <text x="200" y="77" textAnchor="middle" fontFamily="Unbounded,sans-serif" fontWeight="700" fontSize="28" fill="#ff5a4f" letterSpacing="3">ЗАПИСЬ</text>
      <ellipse cx="200" cy="402" rx="120" ry="12" fill="#0c070f" />
      <rect x="192" y="300" width="16" height="96" fill="url(#stand)" />
      <path d="M118 396h164a10 10 0 0 0-10-14H128a10 10 0 0 0-10 14z" fill="#3a2c47" />
      <path d="M140 230v20a60 60 0 0 0 120 0v-20" fill="none" stroke="#6b5a7a" strokeWidth="10" strokeLinecap="round" />
      <rect x="150" y="128" width="100" height="168" rx="50" fill="url(#micg)" />
      <g stroke="#2a1e36" strokeWidth="3" opacity=".55"><path d="M156 160h88M152 180h96M151 200h98M151 220h98M152 240h96" /></g>
      <rect x="150" y="252" width="100" height="10" fill="#2a1e36" opacity=".6" />
      <path d="M86 210q-22 30 0 60M64 196q-36 44 0 88M314 210q22 30 0 60M336 196q36 44 0 88" fill="none" stroke="#ff8a5c" strokeWidth="6" strokeLinecap="round" />
      <circle cx="320" cy="150" r="22" fill="#3ed3c0" />
      <path d="M306 150q14-12 28 0q-14 12-28 0z" fill="#05201c" /><path d="M304 162l32-24" stroke="#05201c" strokeWidth="4" strokeLinecap="round" />
    </svg>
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
    <section className="recent">
      <h2>Твои комнаты</h2>
      <ul>
        {recent.map(r => (
          <li key={r.code}>
            <div><b>{r.code}</b><small>{r.takes} {takesWord(r.takes)} · {when(r.at)}{r.host ? ' · ты режиссёр' : ''}{r.video ? ' · ' + r.video : ''}</small></div>
            <button className="btn small" disabled={busy} onClick={() => lobbyGo('open', r.code)}>Открыть</button>
            <button className={`btn small ${armed === r.code ? 'danger armed' : 'ghost danger'}`} onClick={() => { if (armed === r.code) { setArmed(null); forgetRoom(r.code); } else setArmed(r.code); }}>
              {armed === r.code ? 'Точно стереть дубли?' : 'Забыть'}
            </button>
          </li>
        ))}
      </ul>
      <small>Дубли хранятся в этом браузере и возвращаются, когда открываешь комнату снова. Safari может стереть их, если долго не заходить, поэтому важные сессии сохраняй файлом проекта.</small>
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
      <section className="hero">
        <div>
          <h1>Дубляжка</h1>
          <p className="lead">Озвучивайте сериал с друзьями. У всех одна серия, каждый говорит за своего персонажа. А в слепом режиме никто не слышит остальных, пока режиссёр не нажмёт «Раскрыть».</p>
          <form autoComplete="off" onSubmit={e => { e.preventDefault(); lobbyGo(code ? 'join' : 'create', code); }}>
            <label>Как тебя зовут<input className="txt" maxLength={24} value={me.name} onChange={e => setMe('name', e.target.value)} required /></label>
            <label><div>Кого озвучиваешь <span>(необязательно)</span></div><input className="txt" maxLength={32} value={me.role} onChange={e => setMe('role', e.target.value)} placeholder="например, Шелдон" /></label>
            <div className="row"><button type="button" className="btn primary" disabled={busy} onClick={() => lobbyGo('create')}>Создать комнату</button></div>
            <div className="or">или войти по коду</div>
            <div className="row">
              <input className="txt code-input" maxLength={5} placeholder="КОД" autoCapitalize="characters" value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
              <button type="button" className="btn" disabled={busy} onClick={() => lobbyGo('join', code)}>Войти</button>
            </div>
            <p className="err" role="alert">{err}</p>
            {reclaim && <div className="row"><button type="button" className="btn primary" disabled={busy} onClick={() => lobbyGo('reclaim', reclaim)}>Вернуться режиссёром в комнату {reclaim}</button></div>}
          </form>
        </div>
        <HeroArt />
      </section>
      <RecentRooms />
      <section className="how">
        <div><b>Скачайте одну серию</b><p>У каждого должен быть одинаковый видеофайл. По сети он не передаётся, идут только команды и ваши голоса.</p></div>
        <div><b>Соберитесь в комнате</b><p>Создатель комнаты становится режиссёром. Друзьям нужен код или ссылка. И наденьте наушники, чтобы звук серии не попадал в микрофон.</p></div>
        <div><b>Пишите дубли</b><p>«Вместе»: все слышат друг друга вживую. «Слепой»: каждый говорит в тишине, а голоса сводятся только при раскрытии.</p></div>
      </section>
    </main>
  );
}
