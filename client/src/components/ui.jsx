import { Link, NavLink, useNavigate } from 'react-router-dom';
import { CircleAlert, LayoutGrid, LogIn, LogOut, Plus, Ticket } from 'lucide-react';
import { fmtPoints, useAuth } from '../api.js';

export function LogoMark({ className = 'logo-mark' }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="currentColor" />
      <circle cx="16" cy="15" r="7" fill="none" stroke="var(--bg)" strokeWidth="2.5" />
      <path d="M19.5 18.5 24 23" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link to="/" className="logo">
      <LogoMark />
      Quizroom
    </Link>
  );
}

export function TopBar() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const icon = { size: 16, strokeWidth: 1.5 };
  return (
    <header className="topbar">
      <Logo />
      {user && (
        <nav>
          <NavLink to="/dashboard" className="navlink">
            <LayoutGrid {...icon} />
            <span>Кабинет</span>
          </NavLink>
          <NavLink to="/join" className="navlink">
            <Ticket {...icon} />
            <span>Войти по коду</span>
          </NavLink>
        </nav>
      )}
      <div className="spacer" />
      {user ? (
        <div className="row-12">
          {user.role === 'organizer' && (
            <Link to="/quizzes/new" className="btn btn-primary btn-sm">
              <Plus {...icon} />
              Новый квиз
            </Link>
          )}
          <span className="small secondary">{user.name}</span>
          <button
            className="btn btn-ghost btn-sm btn-icon"
            title="Выйти"
            aria-label="Выйти"
            onClick={() => {
              signOut();
              navigate('/');
            }}
          >
            <LogOut {...icon} />
          </button>
        </div>
      ) : (
        <div className="row-12">
          <Link to="/login" className="navlink">
            <LogIn {...icon} />
            Войти
          </Link>
          <Link to="/register" className="btn btn-primary btn-sm">
            Создать аккаунт
          </Link>
        </div>
      )}
    </header>
  );
}

export function FormError({ children }) {
  if (!children) return null;
  return (
    <div className="form-error" role="alert">
      <CircleAlert size={16} strokeWidth={1.5} />
      {children}
    </div>
  );
}

export function RoomCode({ code, large }) {
  return (
    <div className={`room-code${large ? ' lg' : ''}`} aria-label={`Код комнаты ${code}`}>
      {code.split('').map((ch, i) => (
        <span key={i}>{ch}</span>
      ))}
    </div>
  );
}

export function Leaderboard({ players, limit, meId }) {
  const list = limit ? players.slice(0, limit) : players;
  if (list.length === 0) return <p className="muted small">Пока никого нет</p>;
  return (
    <div className="board">
      {list.map((p) => (
        <div key={p.userId ?? p.nickname} className={`board-row${p.place <= 3 ? ' top' : ''}${p.userId === meId || p.isMe ? ' me' : ''}`}>
          <span className="place">{p.place}</span>
          <span>{p.nickname}</span>
          <span className="score">{fmtPoints(p.score)}</span>
        </div>
      ))}
    </div>
  );
}

export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export function Timer({ share }) {
  return (
    <div className="timer" role="progressbar" aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ transform: `scaleX(${share})` }} />
    </div>
  );
}

export function Spinner() {
  return <p className="muted small" style={{ padding: 32 }}>Загружаем…</p>;
}
