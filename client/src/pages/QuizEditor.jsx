import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Check, Image as ImageIcon, ImagePlus, Plus, Trash2, Type, X } from 'lucide-react';
import { api } from '../api.js';
import { FormError, LETTERS, Spinner } from '../components/ui.jsx';

const icon = { size: 16, strokeWidth: 1.5 };
let seq = 0;
const uid = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

const blankQuestion = () => ({
  key: uid('q'),
  category: 'Общие знания',
  kind: 'text',
  text: '',
  imageUrl: '',
  multiple: false,
  timeLimit: '',
  options: [
    { id: uid('o'), text: '' },
    { id: uid('o'), text: '' },
    { id: uid('o'), text: '' },
    { id: uid('o'), text: '' },
  ],
  correct: [],
});

const blankQuiz = () => ({
  title: '',
  description: '',
  timePerQuestion: 20,
  basePoints: 1000,
  speedBonus: true,
  showAnswers: true,
  shuffleQuestions: false,
  questions: [blankQuestion()],
});

export default function QuizEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [quiz, setQuiz] = useState(id ? null : blankQuiz());
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api('/meta').then((m) => setCategories(m.categories));
    if (id) {
      api(`/quizzes/${id}`)
        .then((q) => setQuiz({ ...q, questions: q.questions.map((x) => ({ ...x, key: uid('q'), timeLimit: x.timeLimit ?? '', imageUrl: x.imageUrl ?? '' })) }))
        .catch((e) => setError(e.message));
    }
  }, [id]);

  if (!quiz) return <main className="page-narrow">{error ? <FormError>{error}</FormError> : <Spinner />}</main>;

  const set = (patch) => {
    setSaved(false);
    setQuiz((q) => ({ ...q, ...patch }));
  };
  const setQuestion = (key, patch) =>
    set({ questions: quiz.questions.map((q) => (q.key === key ? { ...q, ...patch } : q)) });
  const move = (index, dir) => {
    const list = [...quiz.questions];
    const [item] = list.splice(index, 1);
    list.splice(index + dir, 0, item);
    set({ questions: list });
  };

  const save = async (andLaunch) => {
    setSaving(true);
    setError('');
    try {
      const body = { ...quiz, questions: quiz.questions.map(({ key, ...q }) => ({ ...q, timeLimit: q.timeLimit || null })) };
      const res = id
        ? await api(`/quizzes/${id}`, { method: 'PUT', body })
        : await api('/quizzes', { method: 'POST', body });
      if (andLaunch) {
        const { code } = await api('/sessions', { method: 'POST', body: { quizId: res.id } });
        navigate(`/host/${code}`);
        return;
      }
      setSaved(true);
      if (!id) navigate(`/quizzes/${res.id}`, { replace: true });
    } catch (e) {
      setError(e.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="page editor">
      <div className="page-head">
        <div className="stack-8">
          <span className="meta">{id ? 'Редактирование' : 'Новый квиз'}</span>
          <h1 className="page-title">{quiz.title || 'Без названия'}</h1>
        </div>
        <div className="row-8">
          {saved && <span className="small muted row-8"><Check {...icon} />Сохранено</span>}
          <button className="btn btn-secondary" disabled={saving} onClick={() => save(false)}>Сохранить</button>
          <button className="btn btn-accent" disabled={saving} onClick={() => save(true)}>Сохранить и запустить</button>
        </div>
      </div>
      <FormError>{error}</FormError>

      <div className="editor-grid" style={{ marginTop: error ? 16 : 0 }}>
        <aside className="card card-pad stack-16 editor-settings">
          <label className="field">
            <span>Название</span>
            <input className="input" value={quiz.title} maxLength={80} placeholder="Разминка перед митапом"
              onChange={(e) => set({ title: e.target.value })} />
          </label>
          <label className="field">
            <span>Описание</span>
            <textarea className="textarea" value={quiz.description} maxLength={300} rows={2}
              onChange={(e) => set({ description: e.target.value })} />
          </label>
          <div className="grid-2">
            <label className="field">
              <span>Время на вопрос</span>
              <div className="input-unit">
                <input className="input mono" type="number" min={5} max={120} value={quiz.timePerQuestion}
                  onChange={(e) => set({ timePerQuestion: e.target.value })} />
                <span>с</span>
              </div>
            </label>
            <label className="field">
              <span>Очки за ответ</span>
              <input className="input mono" type="number" min={100} max={2000} step={100} value={quiz.basePoints}
                onChange={(e) => set({ basePoints: e.target.value })} />
            </label>
          </div>
          <div className="stack-12 divider-top">
            <span className="small secondary">Правила</span>
            <Toggle checked={quiz.speedBonus} onChange={(v) => set({ speedBonus: v })} title="Бонус за скорость"
              text="Быстрый правильный ответ даёт до 100% очков, ответ в последнюю секунду — 50%" />
            <Toggle checked={quiz.showAnswers} onChange={(v) => set({ showAnswers: v })} title="Показывать правильный ответ"
              text="После каждого вопроса участники видят разбор" />
            <Toggle checked={quiz.shuffleQuestions} onChange={(v) => set({ shuffleQuestions: v })} title="Перемешивать вопросы"
              text="Порядок меняется при каждом запуске" />
          </div>
        </aside>

        <section className="stack-16">
          {quiz.questions.map((q, i) => (
            <QuestionCard
              key={q.key}
              q={q}
              index={i}
              total={quiz.questions.length}
              categories={categories}
              defaultTime={quiz.timePerQuestion}
              onChange={(patch) => setQuestion(q.key, patch)}
              onMove={(dir) => move(i, dir)}
              onRemove={() => set({ questions: quiz.questions.filter((x) => x.key !== q.key) })}
              onError={setError}
            />
          ))}
          <button className="btn btn-secondary add-question" onClick={() => set({ questions: [...quiz.questions, blankQuestion()] })}
            disabled={quiz.questions.length >= 50}>
            <Plus {...icon} />
            Добавить вопрос
          </button>
        </section>
      </div>
    </main>
  );
}

function Toggle({ checked, onChange, title, text }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="stack-8" style={{ gap: 2 }}>
        <span className="small">{title}</span>
        <span className="hint">{text}</span>
      </span>
    </label>
  );
}

function QuestionCard({ q, index, total, categories, defaultTime, onChange, onMove, onRemove, onError }) {
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);

  const toggleCorrect = (optId) => {
    if (q.multiple) {
      onChange({ correct: q.correct.includes(optId) ? q.correct.filter((x) => x !== optId) : [...q.correct, optId] });
    } else {
      onChange({ correct: [optId] });
    }
  };

  const setOption = (optId, text) => onChange({ options: q.options.map((o) => (o.id === optId ? { ...o, text } : o)) });
  const removeOption = (optId) =>
    onChange({ options: q.options.filter((o) => o.id !== optId), correct: q.correct.filter((x) => x !== optId) });

  const upload = async (file) => {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) return onError('Картинка должна весить не больше 3 МБ');
    setUploading(true);
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      const { url } = await api('/uploads', { method: 'POST', body: { dataUrl } });
      onChange({ imageUrl: url });
    } catch (e) {
      onError(e.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <article className="card question-card">
      <header className="question-head">
        <span className="meta">Вопрос {index + 1}</span>
        <div className="row-8 wrap">
          <select className="select select-sm" value={q.category} onChange={(e) => onChange({ category: e.target.value })} aria-label="Категория">
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
          <div className="segmented" role="group" aria-label="Тип вопроса">
            <button type="button" className={q.kind === 'text' ? 'on' : ''} onClick={() => onChange({ kind: 'text' })}>
              <Type {...icon} />Текст
            </button>
            <button type="button" className={q.kind === 'image' ? 'on' : ''} onClick={() => onChange({ kind: 'image' })}>
              <ImageIcon {...icon} />Картинка
            </button>
          </div>
          <div className="segmented" role="group" aria-label="Выбор ответа">
            <button type="button" className={!q.multiple ? 'on' : ''} onClick={() => onChange({ multiple: false, correct: q.correct.slice(0, 1) })}>
              Один ответ
            </button>
            <button type="button" className={q.multiple ? 'on' : ''} onClick={() => onChange({ multiple: true })}>
              Несколько
            </button>
          </div>
        </div>
        <div className="row-8 question-tools">
          <button className="btn btn-ghost btn-sm btn-icon" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Выше" title="Выше">
            <ArrowUp {...icon} />
          </button>
          <button className="btn btn-ghost btn-sm btn-icon" disabled={index === total - 1} onClick={() => onMove(1)} aria-label="Ниже" title="Ниже">
            <ArrowDown {...icon} />
          </button>
          <button className="btn btn-ghost btn-sm btn-icon" disabled={total === 1} onClick={onRemove} aria-label="Удалить вопрос" title="Удалить вопрос">
            <Trash2 {...icon} />
          </button>
        </div>
      </header>

      <div className="question-body stack-16">
        <textarea className="textarea question-text" rows={2} maxLength={300} placeholder="Текст вопроса"
          value={q.text} onChange={(e) => onChange({ text: e.target.value })} />

        {q.kind === 'image' && (
          <div className="image-slot">
            {q.imageUrl ? (
              <div className="image-preview">
                <img src={q.imageUrl} alt="" />
                <button className="btn btn-secondary btn-sm" onClick={() => onChange({ imageUrl: '' })}>
                  <X {...icon} />Убрать
                </button>
              </div>
            ) : (
              <button className="image-drop" onClick={() => fileRef.current?.click()} disabled={uploading}>
                <ImagePlus size={18} strokeWidth={1.5} />
                <span>{uploading ? 'Загружаем…' : 'Загрузить картинку'}</span>
                <span className="hint">PNG, JPEG, WebP или GIF до 3 МБ</span>
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden
              onChange={(e) => upload(e.target.files?.[0])} />
          </div>
        )}

        <div className="stack-8">
          <span className="hint">{q.multiple ? 'Отметьте все правильные варианты' : 'Отметьте правильный вариант'}</span>
          {q.options.map((o, k) => {
            const on = q.correct.includes(o.id);
            return (
              <div className={`option-edit${on ? ' on' : ''}`} key={o.id}>
                <button type="button" className={`mark${q.multiple ? ' square' : ''}`} onClick={() => toggleCorrect(o.id)}
                  aria-pressed={on} aria-label={on ? 'Правильный ответ' : 'Отметить как правильный'}>
                  {on && <Check size={14} strokeWidth={2} />}
                </button>
                <span className="keycap">{LETTERS[k]}</span>
                <input className="input" value={o.text} maxLength={120} placeholder={`Вариант ${LETTERS[k]}`}
                  onChange={(e) => setOption(o.id, e.target.value)} />
                <button className="btn btn-ghost btn-sm btn-icon" disabled={q.options.length <= 2} onClick={() => removeOption(o.id)}
                  aria-label="Удалить вариант" title="Удалить вариант">
                  <X {...icon} />
                </button>
              </div>
            );
          })}
          <div className="between" style={{ marginTop: 4 }}>
            <button className="btn btn-ghost btn-sm" disabled={q.options.length >= 6}
              onClick={() => onChange({ options: [...q.options, { id: uid('o'), text: '' }] })}>
              <Plus {...icon} />Вариант
            </button>
            <label className="row-8 small secondary">
              Своё время
              <div className="input-unit">
                <input className="input input-sm mono" type="number" min={5} max={120} placeholder={String(defaultTime)}
                  value={q.timeLimit} onChange={(e) => onChange({ timeLimit: e.target.value })} />
                <span>с</span>
              </div>
            </label>
          </div>
        </div>
      </div>
    </article>
  );
}
