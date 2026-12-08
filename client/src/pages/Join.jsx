import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, useAuth } from '../api.js';
import { FormError } from '../components/ui.jsx';

export default function Join() {
  const { code: initial = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState(initial.toUpperCase());
  const [name, setName] = useState(user.name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const room = await api(`/sessions/code/${encodeURIComponent(code.trim())}`);
      if (room.isHost) navigate(`/host/${room.code}`);
      else navigate(`/play/${room.code}?name=${encodeURIComponent(name.trim())}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <main className="auth">
      <form className="card card-pad auth-card stack-16" onSubmit={submit}>
        <h1 className="page-title">Вход в комнату</h1>
        <p className="secondary small">Код из шести символов ведущий показывает на экране</p>
        <FormError>{error}</FormError>
        <label className="field">
          <span>Код комнаты</span>
          <input className="input mono code-input" value={code} required autoFocus={!initial} autoComplete="off"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} placeholder="K7M2QX" />
        </label>
        <label className="field">
          <span>Имя в игре</span>
          <input className="input" value={name} maxLength={24} required autoFocus={Boolean(initial)} onChange={(e) => setName(e.target.value)} />
          <span className="hint">Его увидят ведущий и остальные участники</span>
        </label>
        <button className="btn btn-accent btn-lg" disabled={busy || code.length !== 6}>Войти в комнату</button>
      </form>
    </main>
  );
}
