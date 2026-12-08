import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, FilePlus2, Pencil, Play, Ticket, Trash2, Trophy } from 'lucide-react';
import { api, fmtDate, fmtPoints, plural, useAuth } from '../api.js';
import { FormError, Spinner } from '../components/ui.jsx';

const icon = { size: 16, strokeWidth: 1.5 };

export default function Dashboard() {
  const { user } = useAuth();
  const [history, setHistory] = useState(null);
  const [quizzes, setQuizzes] = useState(null);
  const [error, setError] = useState('');

  const load = () => {
    api('/history').then(setHistory).catch((e) => setError(e.message));
    if (user.role === 'organizer') api('/quizzes').then(setQuizzes).catch((e) => setError(e.message));
  };
  useEffect(load, [user.role]);

  if (!history || (user.role === 'organizer' && !quizzes)) {
    return <main className="page">{error ? <FormError>{error}</FormError> : <Spinner />}</main>;
  }

  return (
    <main className="page stack-24">
      <div className="page-head">
        <div className="stack-8">
          <span className="meta">{user.role === 'organizer' ? 'Организатор' : 'Участник'}</span>
          <h1 className="page-title">{user.role === 'organizer' ? 'Ваши квизы' : 'Ваши игры'}</h1>
        </div>
        {user.role === 'participant' && (
          <Link to="/join" className="btn btn-primary"><Ticket {...icon} />Войти по коду</Link>
        )}
      </div>
      <FormError>{error}</FormError>
      <Stats role={user.role} quizzes={quizzes} history={history} />
      {user.role === 'organizer' ? (
        <OrganizerView quizzes={quizzes} hosted={history.hosted} played={history.played} reload={load} onError={setError} />
      ) : (
        <PlayedList played={history.played} />
      )}
    </main>
  );
}

function OrganizerView({ quizzes, hosted, played, reload, onError }) {
  const navigate = useNavigate();
  const [busyId, setBusyId] = useState(null);

  const launch = async (quizId) => {
    setBusyId(quizId);
    try {
      const { code } = await api('/sessions', { method: 'POST', body: { quizId } });
      navigate(`/host/${code}`);
    } catch (e) {
      onError(e.message);
      setBusyId(null);
    }
  };

  const remove = async (quiz) => {
    if (!window.confirm(`Удалить квиз «${quiz.title}» вместе с историей его игр?`)) return;
    try {
      await api(`/quizzes/${quiz.id}`, { method: 'DELETE' });
      reload();
    } catch (e) {
      onError(e.message);
    }
  };

  return (
    <div className="dash-grid">
      <section className="card">
        {quizzes.length === 0 ? (
          <div className="empty">
            <FilePlus2 size={24} strokeWidth={1.5} />
            <p>Квизов пока нет. Начните с первого, можно с трёх-четырёх вопросов</p>
            <Link to="/quizzes/new" className="btn btn-primary">Создать квиз</Link>
          </div>
        ) : (
          <div className="list">
            <div className="list-row list-head quiz-cols">
              <span>Название</span>
              <span>Вопросы</span>
              <span>Игры</span>
              <span>Изменён</span>
              <span />
            </div>
            {quizzes.map((q) => (
              <div className="list-row quiz-cols" key={q.id}>
                <div className="stack-8" style={{ gap: 2, minWidth: 0 }}>
                  <Link to={`/quizzes/${q.id}`} className="ellipsis">{q.title}</Link>
                  <span className="small muted ellipsis">{q.description || `${q.timePerQuestion} с на вопрос`}</span>
                </div>
                <span className="mono small">{q.questionCount}</span>
                <span className="mono small">{q.runs}</span>
                <span className="meta">{fmtDate(q.updatedAt)}</span>
                <div className="row-8" style={{ justifyContent: 'flex-end' }}>
                  <Link to={`/quizzes/${q.id}`} className="btn btn-ghost btn-sm btn-icon" title="Редактировать" aria-label="Редактировать">
                    <Pencil {...icon} />
                  </Link>
                  <button className="btn btn-ghost btn-sm btn-icon" title="Удалить" aria-label="Удалить" onClick={() => remove(q)}>
                    <Trash2 {...icon} />
                  </button>
                  <button className="btn btn-accent btn-sm" disabled={busyId === q.id || q.questionCount === 0} onClick={() => launch(q.id)}>
                    <Play {...icon} />
                    Запустить
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <aside className="stack-16">
        <section className="card">
          <div className="side-head">
            <h2 className="side-title">Проведённые игры</h2>
            <span className="meta">{hosted.length}</span>
          </div>
          {hosted.length === 0 ? (
            <p className="small muted" style={{ padding: '0 20px 20px' }}>Здесь появятся игры после первого запуска</p>
          ) : (
            <div className="list">
              {hosted.slice(0, 8).map((s) => (
                <Link to={`/results/${s.id}`} className="list-row side-row" key={s.id}>
                  <div className="stack-8" style={{ gap: 2, minWidth: 0 }}>
                    <span className="ellipsis">{s.quiz_title}</span>
                    <span className="meta">
                      {fmtDate(s.finished_at)} · {s.players} {plural(s.players, 'участник', 'участника', 'участников')}
                    </span>
                  </div>
                  <ChevronRight {...icon} className="muted" />
                </Link>
              ))}
            </div>
          )}
        </section>
        {played.length > 0 && <PlayedList played={played} compact />}
      </aside>
    </div>
  );
}

function PlayedList({ played, compact }) {
  if (played.length === 0) {
    return (
      <section className="card">
        <div className="empty">
          <Trophy size={24} strokeWidth={1.5} />
          <p>Вы ещё не участвовали в квизах. Попросите у ведущего код комнаты</p>
          <Link to="/join" className="btn btn-primary">Ввести код</Link>
        </div>
      </section>
    );
  }
  return (
    <section className="card">
      {compact && (
        <div className="side-head">
          <h2 className="side-title">Сыгранные квизы</h2>
          <span className="meta">{played.length}</span>
        </div>
      )}
      <div className="list">
        {!compact && (
          <div className="list-row list-head played-cols">
            <span>Квиз</span>
            <span>Место</span>
            <span>Верно</span>
            <span>Очки</span>
            <span />
          </div>
        )}
        {played.map((g) => (
          <Link to={`/results/${g.id}`} className={`list-row ${compact ? 'side-row' : 'played-cols'}`} key={g.id}>
            <div className="stack-8" style={{ gap: 2, minWidth: 0 }}>
              <span className="ellipsis">{g.quiz_title}</span>
              <span className="meta">{fmtDate(g.finished_at)}{compact && ` · ${g.place} место из ${g.players}`}</span>
            </div>
            {!compact && (
              <>
                <span className="mono small">{g.place} из {g.players}</span>
                <span className="mono small">{g.correct} из {g.answered}</span>
                <span className="mono small">{fmtPoints(g.score)}</span>
              </>
            )}
            <ChevronRight {...icon} className="muted" />
          </Link>
        ))}
      </div>
    </section>
  );
}

function Stats({ role, quizzes, history }) {
  const items =
    role === 'organizer'
      ? [
          ['Квизов', quizzes.length],
          ['Проведено игр', history.hosted.length],
          ['Участников всего', history.hosted.reduce((s, h) => s + h.players, 0)],
          ['Вопросов в базе', quizzes.reduce((s, q) => s + q.questionCount, 0)],
        ]
      : (() => {
          const p = history.played;
          const answered = p.reduce((s, g) => s + g.answered, 0);
          const correct = p.reduce((s, g) => s + g.correct, 0);
          return [
            ['Сыграно квизов', p.length],
            ['Первых мест', p.filter((g) => g.place === 1).length],
            ['Верных ответов', answered ? `${Math.round((correct / answered) * 100)}%` : '—'],
            ['Лучший результат', p.length ? fmtPoints(Math.max(...p.map((g) => g.score))) : '—'],
          ];
        })();
  return (
    <div className="stats">
      {items.map(([label, value]) => (
        <div className="card stat" key={label}>
          <span className="small secondary">{label}</span>
          <span className="stat-value">{value}</span>
        </div>
      ))}
    </div>
  );
}
