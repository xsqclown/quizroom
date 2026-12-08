import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Mic, UserRound } from 'lucide-react';
import { api, useAuth } from '../api.js';
import { FormError } from '../components/ui.jsx';

function useAfterAuth() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  return () => navigate(params.get('next') || '/dashboard', { replace: true });
}

export function Login() {
  const { signIn } = useAuth();
  const done = useAfterAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      signIn(await api('/auth/login', { method: 'POST', body: form }));
      done();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth">
      <form className="card card-pad auth-card stack-16" onSubmit={submit}>
        <h1 className="page-title">Вход</h1>
        <FormError>{error}</FormError>
        <label className="field">
          <span>Почта</span>
          <input className="input" type="email" autoComplete="email" required value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </label>
        <label className="field">
          <span>Пароль</span>
          <input className="input" type="password" autoComplete="current-password" required value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </label>
        <button className="btn btn-primary" disabled={busy}>Войти</button>
        <p className="small secondary">
          Нет аккаунта? <Link to="/register" className="link">Зарегистрируйтесь</Link>
        </p>
      </form>
    </main>
  );
}

export function Register() {
  const { signIn } = useAuth();
  const done = useAfterAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'participant' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      signIn(await api('/auth/register', { method: 'POST', body: form }));
      done();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const roles = [
    { id: 'participant', icon: UserRound, title: 'Участник', text: 'Подключаюсь к квизам по коду' },
    { id: 'organizer', icon: Mic, title: 'Организатор', text: 'Создаю квизы и веду игру' },
  ];

  return (
    <main className="auth">
      <form className="card card-pad auth-card stack-16" onSubmit={submit}>
        <h1 className="page-title">Регистрация</h1>
        <FormError>{error}</FormError>
        <div className="role-pick" role="radiogroup" aria-label="Роль">
          {roles.map(({ id, icon: Icon, title, text }) => (
            <button type="button" key={id} role="radio" aria-checked={form.role === id}
              className={`role-option${form.role === id ? ' on' : ''}`} onClick={() => setForm({ ...form, role: id })}>
              <Icon size={18} strokeWidth={1.5} />
              <span className="stack-8" style={{ gap: 2 }}>
                <span>{title}</span>
                <span className="small muted">{text}</span>
              </span>
            </button>
          ))}
        </div>
        <label className="field">
          <span>Имя</span>
          <input className="input" autoComplete="name" required minLength={2} value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label className="field">
          <span>Почта</span>
          <input className="input" type="email" autoComplete="email" required value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </label>
        <label className="field">
          <span>Пароль</span>
          <input className="input" type="password" autoComplete="new-password" required minLength={6} value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <span className="hint">Не короче шести символов</span>
        </label>
        <button className="btn btn-primary" disabled={busy}>Создать аккаунт</button>
        <p className="small secondary">
          Уже есть аккаунт? <Link to="/login" className="link">Войдите</Link>
        </p>
      </form>
    </main>
  );
}
