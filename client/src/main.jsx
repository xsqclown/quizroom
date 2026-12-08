import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import '@fontsource/golos-text/400.css';
import '@fontsource/golos-text/500.css';
import '@fontsource/golos-text/600.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './styles.css';
import { AuthProvider, useAuth } from './api.js';
import { Spinner, TopBar } from './components/ui.jsx';
import Landing from './pages/Landing.jsx';
import { Login, Register } from './pages/Auth.jsx';
import Dashboard from './pages/Dashboard.jsx';
import QuizEditor from './pages/QuizEditor.jsx';
import Join from './pages/Join.jsx';
import Host from './pages/Host.jsx';
import Play from './pages/Play.jsx';
import Results from './pages/Results.jsx';

function RequireAuth({ children, role }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (role && user.role !== role) return <Navigate to="/dashboard" replace />;
  return children;
}

function WithBar({ children }) {
  return (
    <>
      <TopBar />
      {children}
    </>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<WithBar><Landing /></WithBar>} />
      <Route path="/login" element={<WithBar><Login /></WithBar>} />
      <Route path="/register" element={<WithBar><Register /></WithBar>} />
      <Route path="/dashboard" element={<RequireAuth><WithBar><Dashboard /></WithBar></RequireAuth>} />
      <Route path="/quizzes/new" element={<RequireAuth role="organizer"><WithBar><QuizEditor /></WithBar></RequireAuth>} />
      <Route path="/quizzes/:id" element={<RequireAuth role="organizer"><WithBar><QuizEditor /></WithBar></RequireAuth>} />
      <Route path="/join" element={<RequireAuth><WithBar><Join /></WithBar></RequireAuth>} />
      <Route path="/join/:code" element={<RequireAuth><WithBar><Join /></WithBar></RequireAuth>} />
      <Route path="/host/:code" element={<RequireAuth role="organizer"><Host /></RequireAuth>} />
      <Route path="/play/:code" element={<RequireAuth><Play /></RequireAuth>} />
      <Route path="/results/:id" element={<RequireAuth><WithBar><Results /></WithBar></RequireAuth>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
