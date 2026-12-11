import { useState, type FormEvent } from 'react';
import { isValidPassword } from '@shared/validation';
import { useAuth } from '../auth/AuthContext';

export default function AccountPage() {
  const { user, changePassword } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!currentPassword) {
      setError('Enter your current password');
      return;
    }
    if (!isValidPassword(newPassword)) {
      setError('New password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Password updated. Use your new password next time you sign in.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update password');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stack" style={{ maxWidth: 540 }}>
      <div className="page-header">
        <h1>My Account</h1>
      </div>

      <section className="card stack-sm">
        <h2 style={{ fontSize: '1.0625rem' }}>Profile</h2>
        <p><strong>Name:</strong> {user?.fullName}</p>
        <p><strong>Username:</strong> {user?.username}</p>
        <p><strong>Mobile:</strong> {user?.mobile}</p>
        <p>
          <strong>Role:</strong> <span className="badge badge-accent">{user?.role}</span>
        </p>
      </section>

      <section className="card stack">
        <h2 style={{ fontSize: '1.0625rem' }}>Change Password</h2>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {success && <div className="alert alert-success" role="status">{success}</div>}
        <form className="stack-sm" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="acc-current">Current password</label>
            <input
              id="acc-current"
              className="input"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="acc-new">New password (at least 8 characters)</label>
            <input
              id="acc-new"
              className="input"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="acc-confirm">Confirm new password</label>
            <input
              id="acc-confirm"
              className="input"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Updating...' : 'Update password'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
