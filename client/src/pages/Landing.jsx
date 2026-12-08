import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Users } from 'lucide-react';
import { useAuth } from '../api.js';
import { LETTERS, RoomCode } from '../components/ui.jsx';

const PREVIEW_PLAYERS = [
  { place: 1, nickname: 'Марина К.', score: 4210 },
  { place: 2, nickname: 'Игорь', score: 3985 },
  { place: 3, nickname: 'Team Backend', score: 3720 },
  { place: 4, nickname: 'Лёша', score: 2860 },
];

export default function Landing() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState('');

  const join = (e) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c) navigate(`/join/${c}`);
  };

  return (
    <main className="landing">
      <section className="landing-hero">
        <div className="landing-copy enter">
          <h1 className="hero-title">Квиз на митапе, который зал проходит вместе с ведущим</h1>
          <p className="hero-sub">
            Соберите вопросы, выведите код комнаты на экран, и участники ответят со своих телефонов. Очки считаются
            сразу, лидерборд появляется после каждого вопроса.
          </p>
          <div className="row-12 wrap" style={{ marginTop: 32 }}>
            <Link to={user ? (user.role === 'organizer' ? '/quizzes/new' : '/dashboard') : '/register'} className="btn btn-accent btn-lg">
              Провести квиз
              <ArrowRight size={18} strokeWidth={1.5} />
            </Link>
          </div>
          <form onSubmit={join} className="join-inline">
            <label className="small secondary" htmlFor="code">Уже есть код комнаты</label>
            <div className="row-8">
              <input
                id="code"
                className="input mono"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 6))}
                placeholder="K7M2QX"
                autoComplete="off"
                style={{ width: 160, letterSpacing: '0.08em' }}
              />
              <button className="btn btn-secondary">Войти</button>
            </div>
          </form>
        </div>

        <div className="preview enter" style={{ animationDelay: '60ms' }} aria-hidden="true">
          <div className="stage preview-stage">
            <div className="between">
              <span className="meta">Вопрос 4 из 10 · История</span>
              <span className="meta">0:12</span>
            </div>
            <div className="timer" style={{ marginTop: 12 }}><div style={{ transform: 'scaleX(0.6)' }} /></div>
            <h2 className="preview-q">В каком году был запущен первый искусственный спутник Земли?</h2>
            <div className="preview-bars">
              {[['1949', 3], ['1957', 27, true], ['1961', 9], ['1969', 5]].map(([t, n, ok], i) => (
                <div className="bar-row" key={t}>
                  <span className="keycap">{LETTERS[i]}</span>
                  <div className={`bar labeled preview-bar${ok ? ' right' : ''}`}><div style={{ width: `${(n / 27) * 100}%` }} /><span>{t}</span></div>
                  <span className="mono small secondary" style={{ textAlign: 'right' }}>{n}</span>
                </div>
              ))}
            </div>
            <div className="preview-foot">
              <div className="stack-8">
                <span className="meta">Код комнаты</span>
                <RoomCode code="K7M2QX" />
              </div>
              <div className="preview-board">
                {PREVIEW_PLAYERS.map((p) => (
                  <div className={`board-row${p.place <= 3 ? ' top' : ''}`} key={p.nickname}>
                    <span className="place">{p.place}</span>
                    <span>{p.nickname}</span>
                    <span className="score">{p.score.toLocaleString('ru-RU')}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="landing-steps">
        {[
          ['Соберите вопросы', 'Текст или картинка, один или несколько правильных ответов, своё время на каждый вопрос'],
          ['Покажите код', 'Участники вводят шесть символов на телефоне. Аккаунт нужен, чтобы сохранить историю игр'],
          ['Ведите игру', 'Вопрос открыт для ответа, пока идёт таймер. После него все видят разбор и места'],
        ].map(([t, d], i) => (
          <div key={t} className="step">
            <span className="meta">0{i + 1}</span>
            <h3>{t}</h3>
            <p className="secondary small">{d}</p>
          </div>
        ))}
        <div className="step step-note">
          <Users size={18} strokeWidth={1.5} className="muted" />
          <p className="secondary small">Для проверки есть демо-аккаунты, они описаны в README репозитория</p>
        </div>
      </section>
    </main>
  );
}
