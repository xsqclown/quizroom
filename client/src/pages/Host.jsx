import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Copy, Flag, Play, SkipForward, Users } from 'lucide-react';
import { fmtPoints, plural } from '../api.js';
import { FormError, LETTERS, Leaderboard, LogoMark, RoomCode, Timer } from '../components/ui.jsx';
import { useCountdown, useRoom } from '../useRoom.js';

const icon = { size: 16, strokeWidth: 1.5 };

export default function Host() {
  const { code } = useParams();
  const { state, error, send, offset, connected } = useRoom(code, 'host');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);

  const act = async (event) => {
    setBusy(true);
    setActionError('');
    const res = await send(event);
    if (!res.ok) setActionError(res.error);
    setBusy(false);
  };

  const joinUrl = `${window.location.origin}/join/${code}`;

  return (
    <div className="stage host">
      <header className="stage-bar">
        <Link to="/dashboard" className="btn btn-ghost btn-sm"><ArrowLeft {...icon} />Кабинет</Link>
        <div className="row-8 stage-title">
          <LogoMark className="logo-mark" />
          <span className="ellipsis">{state?.quizTitle || 'Комната'}</span>
        </div>
        <div className="row-12" style={{ justifyContent: 'flex-end' }}>
          {state && state.phase !== 'lobby' && state.phase !== 'finished' && (
            <span className="meta">Код {code}</span>
          )}
          <span className="row-8 meta"><span className={`dot${connected ? '' : ' off'}`} />{connected ? 'В эфире' : 'Нет связи'}</span>
          {state && state.phase !== 'finished' && (
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => window.confirm('Завершить квиз сейчас? Результаты сохранятся') && act('host:finish')}>
              <Flag {...icon} />Завершить
            </button>
          )}
        </div>
      </header>

      <main className="stage-main">
        {(error || actionError) && <div style={{ marginBottom: 16 }}><FormError>{actionError || error}</FormError></div>}
        {!state ? (
          <p className="muted">Подключаемся к комнате…</p>
        ) : state.phase === 'lobby' ? (
          <Lobby state={state} joinUrl={joinUrl} onStart={() => act('host:start')} busy={busy} />
        ) : state.phase === 'finished' ? (
          <Final state={state} />
        ) : (
          <QuestionView state={state} offset={offset} onNext={() => act('host:next')} busy={busy} />
        )}
      </main>
    </div>
  );
}

function Lobby({ state, joinUrl, onStart, busy }) {
  const [copied, setCopied] = useState(false);
  const online = state.players.filter((p) => p.online).length;
  return (
    <div className="lobby">
      <section className="lobby-code enter">
        <span className="meta">Откройте {window.location.host}/join и введите код</span>
        <RoomCode code={state.code} large />
        <div className="row-8 wrap">
          <button className="btn btn-secondary btn-sm" onClick={() => {
            navigator.clipboard?.writeText(joinUrl);
            setCopied(true);
          }}>
            <Copy {...icon} />{copied ? 'Ссылка скопирована' : 'Скопировать ссылку'}
          </button>
          <span className="meta">{state.total} {plural(state.total, 'вопрос', 'вопроса', 'вопросов')}</span>
        </div>
      </section>
      <section className="lobby-players panel">
        <div className="between" style={{ padding: '20px 20px 12px' }}>
          <h2 className="row-8" style={{ fontSize: 17 }}><Users size={18} strokeWidth={1.5} className="muted" />Участники</h2>
          <span className="mono">{online}</span>
        </div>
        <div className="chips">
          {state.players.length === 0 ? (
            <p className="muted small">Ждём первых участников</p>
          ) : (
            state.players.map((p) => (
              <span key={p.userId} className={`chip${p.online ? '' : ' off'}`}>{p.nickname}</span>
            ))
          )}
        </div>
        <div style={{ padding: 20, borderTop: '1px solid var(--line)' }}>
          <button className="btn btn-accent btn-lg" style={{ width: '100%' }} disabled={busy || online === 0} onClick={onStart}>
            <Play size={18} strokeWidth={1.5} />Начать квиз
          </button>
        </div>
      </section>
    </div>
  );
}

function QuestionView({ state, offset, onNext, busy }) {
  const q = state.question;
  const live = state.phase === 'question';
  const { share, seconds } = useCountdown(q.deadline, q.startedAt, offset, live);
  const online = state.players.filter((p) => p.online).length;
  const maxCount = Math.max(1, ...Object.values(q.counts || {}));
  const last = state.index + 1 === state.total;

  return (
    <div className="q-layout">
      <section className="q-main">
        <div className="between">
          <span className="meta">Вопрос {state.index + 1} из {state.total} · {q.category}{q.multiple ? ' · несколько ответов' : ''}</span>
          <span className="mono q-seconds">{live ? `0:${String(seconds).padStart(2, '0')}` : q.answered >= online && online > 0 ? 'Все ответили' : 'Время вышло'}</span>
        </div>
        <Timer share={live ? share : 0} />
        <h1 className="q-title">{q.text}</h1>
        {q.kind === 'image' && q.imageUrl && <img className="q-image" src={q.imageUrl} alt="" />}

        {live ? (
          <div className="options">
            {q.options.map((o, i) => (
              <div className="option" key={o.id}>
                <span className="keycap">{LETTERS[i]}</span>
                <span className="text">{o.text}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="stack-8">
            {q.options.map((o, i) => {
              const n = q.counts?.[o.id] || 0;
              const right = q.correct?.includes(o.id);
              return (
                <div className="bar-row reveal-row" key={o.id}>
                  <span className="keycap">{LETTERS[i]}</span>
                  <div className={`bar labeled${right ? ' right' : ''}`}>
                    <div style={{ width: `${(n / maxCount) * 100}%` }} />
                    <span>{o.text}{right && <Check size={18} strokeWidth={1.5} style={{ marginLeft: 12, color: 'var(--positive)' }} />}</span>
                  </div>
                  <span className="mono" style={{ textAlign: 'right' }}>{n}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <aside className="q-side panel">
        {live ? (
          <div className="answered">
            <span className="meta">Ответили</span>
            <span className="answered-num mono">{q.answered}<span className="muted"> / {online}</span></span>
          </div>
        ) : (
          <div style={{ padding: '20px 20px 8px' }}>
            <span className="meta">Лидеры</span>
          </div>
        )}
        <div style={{ padding: '0 8px', flex: 1 }}>
          <Leaderboard players={state.players} limit={live ? 5 : 8} />
        </div>
        <div style={{ padding: 20, borderTop: '1px solid var(--line)' }}>
          {live ? (
            <button className="btn btn-secondary" style={{ width: '100%' }} disabled={busy} onClick={onNext}>
              <SkipForward {...icon} />Закрыть вопрос
            </button>
          ) : (
            <button className="btn btn-accent btn-lg" style={{ width: '100%' }} disabled={busy} onClick={onNext}>
              {last ? 'Показать итоги' : 'Следующий вопрос'}<ArrowRight size={18} strokeWidth={1.5} />
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}

function Final({ state }) {
  const [first, second, third] = state.players;
  return (
    <div className="final enter">
      <span className="meta">Квиз завершён · {state.players.length} {plural(state.players.length, 'участник', 'участника', 'участников')}</span>
      {first ? (
        <>
          <h1 className="final-title">Победитель — {first.nickname}</h1>
          <div className="podium">
            {[second, first, third].map((p, i) =>
              p ? (
                <div key={p.userId} className={`podium-col p${p.place}`} style={{ order: i }}>
                  <span className="podium-name">{p.nickname}</span>
                  <span className="mono secondary">{fmtPoints(p.score)}</span>
                  <div className="podium-step"><span className="mono">{p.place}</span></div>
                </div>
              ) : <div key={i} style={{ order: i }} />,
            )}
          </div>
          <div className="panel" style={{ padding: 8, maxWidth: 640, width: '100%' }}>
            <Leaderboard players={state.players} />
          </div>
        </>
      ) : (
        <h1 className="final-title">Никто не успел присоединиться</h1>
      )}
      <div className="row-8">
        <Link to={`/results/${state.sessionId}`} className="btn btn-secondary">Подробная статистика</Link>
        <Link to="/dashboard" className="btn btn-primary">В кабинет</Link>
      </div>
    </div>
  );
}
