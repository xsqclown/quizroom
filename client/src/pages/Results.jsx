import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, fmtDate, plural } from '../api.js';
import { FormError, Leaderboard, Spinner } from '../components/ui.jsx';

export default function Results() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/sessions/${id}/results`).then(setData).catch((e) => setError(e.message));
  }, [id]);

  if (!data) return <main className="page">{error ? <FormError>{error}</FormError> : <Spinner />}</main>;
  const { session, players, questions } = data;
  const n = players.length;

  return (
    <main className="page stack-24">
      <div className="page-head">
        <div className="stack-8">
          <span className="meta">{fmtDate(session.finishedAt || session.createdAt)} · {n} {plural(n, 'участник', 'участника', 'участников')}</span>
          <h1 className="page-title">{session.quizTitle}</h1>
        </div>
      </div>
      <div className="results-grid">
        <section className="card" style={{ padding: 8 }}>
          <div style={{ padding: '12px 12px 4px' }}><h2 className="side-title">Лидерборд</h2></div>
          <Leaderboard players={players} />
        </section>
        <section className="card">
          <div style={{ padding: '20px 20px 8px' }}><h2 className="side-title">Вопросы</h2></div>
          <div className="list">
            <div className="list-row list-head result-cols">
              <span>#</span>
              <span>Вопрос</span>
              <span>Верно</span>
              <span>Среднее время</span>
            </div>
            {questions.map((q, i) => {
              const share = q.answered ? q.correct / q.answered : 0;
              return (
                <div className="list-row result-cols" key={q.id}>
                  <span className="meta">{i + 1}</span>
                  <div className="stack-8" style={{ gap: 2, minWidth: 0 }}>
                    <span>{q.text}</span>
                    <span className="meta">{q.category}</span>
                  </div>
                  <div className="stack-8" style={{ gap: 4 }}>
                    <span className="mono small">{q.correct} из {q.answered}</span>
                    <div className="mini-bar"><div style={{ width: `${share * 100}%` }} /></div>
                  </div>
                  <span className="mono small secondary">{q.answered ? `${(q.avgMs / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} с` : '—'}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
