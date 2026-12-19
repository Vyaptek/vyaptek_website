import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth, homePathForRole } from '../auth/AuthContext';
import { apiFetch } from '../lib/api';

export default function LoginPage() {
  const { user, login, sessionNotice } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // The sign-in service sleeps when idle. Wake it now so it is ready by the time the form is sent.
  useEffect(() => {
    void apiFetch('/api/health', { skipAuth: true }).catch(() => {});
  }, []);

  if (user && !user.mustChangePassword) {
    return <Navigate to={homePathForRole(user.role)} replace />;
  }
  if (user && user.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Enter username and password');
      return;
    }
    setSubmitting(true);
    try {
      const { redirectTo } = await login(username.trim(), password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="card auth-card stack">
        <div className="stack-sm">
          <div className="row">
            <img className="brand-mark" src="/Vyaptek_logo.svg" alt="" width={28} height={28} />
            <h1 style={{ fontSize: '1.375rem' }}>Vyaptek Staff Portal</h1>
          </div>
          <p className="muted">Sign in with your staff username and password.</p>
        </div>

        {sessionNotice && (
          <div className="alert alert-warning" role="status">
            {sessionNotice}
          </div>
        )}

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form className="stack" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="login-username">Username</label>
            <input
              id="login-username"
              className="input"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
