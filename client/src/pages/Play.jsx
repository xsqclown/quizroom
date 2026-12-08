import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Clock, X } from 'lucide-react';
import { fmtPoints, plural } from '../api.js';
import { FormError, LETTERS, Leaderboard, LogoMark, Timer } from '../components/ui.jsx';
import { useCountdown, useRoom } from '../useRoom.js';

const icon = { size: 16, strokeWidth: 1.5 };

export default function Play() {
  const { code } = useParams();
  const [params] = useSearchParams();
  const { state, error, send, offset, connected } = useRoom(code, 'player', params.get('name') || '');

  return (
    <div className="play">
      <header className="play-bar">
        <Link to="/dashboard" className="btn btn-ghost btn-sm btn-icon" aria-label="В кабинет"><ArrowLeft {...icon} /></Link>
        <div className="row-8" style={{ minWidth: 0 }}>
          <LogoMark />
          <span className="ellipsis small">{state?.quizTitle || code}</span>
        </div>
        <div className="row-8" style={{ justifyContent: 'flex-end' }}>
          {state?.me && <span className="mono small">{fmtPoints(state.me.score)}</span>}
          <span className={`dot${connected ? '' : ' off'}`} title={connected ? 'На связи' : 'Нет связи'} />
        </div>
      </header>
      <main className="play-main">
        {error && !state && (
          <div className="stack-16">
            <FormError>{error}</FormError>
            <Link to="/join" className="btn btn-secondary">Ввести другой код</Link>
          </div>
        )}
        {error && state && <FormError>{error}</FormError>}
        {!state && !error && <p className="muted">Подключаемся…</p>}
        {state?.phase === 'lobby' && <Waiting state={state} />}
        {(state?.phase === 'question' || state?.phase === 'reveal') && (
          <Question key={state.question.id} state={state} offset={offset} send={send} />
        )}
        {state?.phase === 'finished' && <Finished state={state} />}
      </main>
    </div>
  );
}

function Waiting({ state }) {
  return (
    <div className="play-center enter">
      <span className="meta">Вы в комнате {state.code}</span>
      <h1 className="play-title">Ждём, когда ведущий начнёт</h1>
      <p className="secondary">
        Играете как <strong className="w500">{state.me?.nickname}</strong>. В комнате {state.players.length}{' '}
        {plural(state.players.length, 'участник', 'участника', 'участников')}
      </p>
      <div className="chips" style={{ justifyContent: 'center', padding: 0 }}>
        {state.players.map((p) => <span key={p.userId} className="chip">{p.nickname}</span>)}
      </div>
    </div>
  );
}

function Question({ state, offset, send }) {
  const q = state.question;
  const live = state.phase === 'question';
  const { share, seconds } = useCountdown(q.deadline, q.startedAt, offset, live);
  const [picked, setPicked] = useState(state.myAnswer?.chosen || []);
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);
  const submitted = Boolean(state.myAnswer);

  useEffect(() => {
    if (state.myAnswer) setPicked(state.myAnswer.chosen);
  }, [state.myAnswer]);

  const submit = async (ids) => {
    setSending(true);
    setErr('');
    const res = await send('player:answer', { questionId: q.id, chosen: ids });
    if (!res.ok) setErr(res.error);
    setSending(false);
  };

  const choose = (id) => {
    if (!live || submitted || sending) return;
    if (q.multiple) setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
    else {
      setPicked([id]);
      submit([id]);
    }
  };

  const optionClass = (id) => {
    const isPicked = picked.includes(id);
    if (!live && q.correct) {
      if (q.correct.includes(id)) return 'right';
      if (isPicked) return 'wrong';
      return 'dim';
    }
    return isPicked ? 'selected' : '';
  };

  return (
    <div className="stack-16 enter">
      <div className="between">
        <span className="meta">{state.index + 1} из {state.total} · {q.category}</span>
        <span className="mono small">{live ? `0:${String(seconds).padStart(2, '0')}` : ''}</span>
      </div>
      <Timer share={live ? share : 0} />
      <h1 className="play-q">{q.text}</h1>
      {q.kind === 'image' && q.imageUrl && <img className="q-image" src={q.imageUrl} alt="" />}
      {q.multiple && live && !submitted && <p className="hint">Можно выбрать несколько вариантов</p>}

      <div className="options">
        {q.options.map((o, i) => (
          <button key={o.id} className={`option ${optionClass(o.id)}`} disabled={!live || submitted || sending} onClick={() => choose(o.id)}>
            <span className="keycap">{LETTERS[i]}</span>
            <span className="text">{o.text}</span>
            {!live && q.correct?.includes(o.id) && <Check size={18} strokeWidth={1.5} style={{ color: 'var(--positive)' }} />}
          </button>
        ))}
      </div>

      {err && <FormError>{err}</FormError>}

      {live && q.multiple && !submitted && (
        <button className="btn btn-accent btn-lg" disabled={picked.length === 0 || sending} onClick={() => submit(picked)}>
          Ответить
        </button>
      )}

      {live && submitted && (
        <div className="notice"><Clock {...icon} />Ответ принят. Ждём остальных или конца времени</div>
      )}

      {!live && <Verdict state={state} />}
    </div>
  );
}

function Verdict({ state }) {
  const a = state.myAnswer;
  const me = state.me;
  let title;
  let cls = '';
  if (!a) title = 'Вы не успели ответить';
  else if (a.correct === undefined) title = 'Ответ засчитан, разбор после квиза';
  else if (a.correct) {
    title = `Верно, +${fmtPoints(a.points)}`;
    cls = 'ok';
  } else {
    title = 'Неверно';
    cls = 'bad';
  }
  return (
    <div className={`verdict ${cls}`}>
      <div className="row-8">
        {cls === 'ok' ? <Check size={18} strokeWidth={1.5} /> : cls === 'bad' ? <X size={18} strokeWidth={1.5} /> : <Clock size={18} strokeWidth={1.5} />}
        <span className="w500">{title}</span>
      </div>
      {me && (
        <span className="mono small secondary">
          {me.place} место · {fmtPoints(me.score)}
        </span>
      )}
    </div>
  );
}

function Finished({ state }) {
  const me = state.me;
  return (
    <div className="stack-24 enter">
      <div className="play-center" style={{ paddingTop: 24 }}>
        <span className="meta">Квиз завершён</span>
        <h1 className="play-title">{me ? `${me.place} место из ${state.players.length}` : 'Итоги'}</h1>
        {me && <p className="secondary mono">{fmtPoints(me.score)} {plural(me.score, 'очко', 'очка', 'очков')}</p>}
      </div>
      <div className="panel" style={{ padding: 8 }}>
        <Leaderboard players={state.players} meId={me?.userId} />
      </div>
      <div className="row-8" style={{ justifyContent: 'center' }}>
        <Link to={`/results/${state.sessionId}`} className="btn btn-secondary">Разбор вопросов</Link>
        <Link to="/dashboard" className="btn btn-primary">В кабинет</Link>
      </div>
    </div>
  );
}
