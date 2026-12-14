import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ROLES, type Role, type StaffUser } from '@shared/types';
import { isValidPassword } from '@shared/validation';
import { apiFetch } from '../../lib/api';
import { listStaffUsers } from '../../lib/users';
import { useAuth } from '../../auth/AuthContext';
import ModalDialog from '../../components/ModalDialog';
import UserFormDialog from '../../components/admin/UserFormDialog';
import { useCachedLoad } from '../../lib/queryCache';

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [resetTarget, setResetTarget] = useState<StaffUser | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);

  const [deactivateTarget, setDeactivateTarget] = useState<StaffUser | null>(null);

  const cachedLoad = useCachedLoad();
  const loadUsers = useCallback(async () => {
    setError(null);
    try {
      await cachedLoad('admin:users', listStaffUsers, (res) => setUsers(res.users), setLoading);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [cachedLoad]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleDeactivate = async () => {
    if (!deactivateTarget) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        openLeadsCount: number;
        futureAgendaCount: number;
      }>(`/api/admin/users/${deactivateTarget.uid}/deactivate`, { method: 'POST' });
      setNotice(
        `${deactivateTarget.fullName} deactivated. Open leads moved to Unassigned: ${res.openLeadsCount}. Future agenda items affected: ${res.futureAgendaCount}.`,
      );
      setDeactivateTarget(null);
      await loadUsers();
    } catch (err) {
      setDeactivateTarget(null);
      setError(err instanceof Error ? err.message : 'Could not deactivate user');
    }
  };

  const handleReactivate = async (target: StaffUser) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/users/${target.uid}/reactivate`, { method: 'POST' });
      setNotice(`${target.fullName} reactivated.`);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reactivate user');
    }
  };

  const handleRoleChange = async (target: StaffUser, role: Role) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/users/${target.uid}/role`, {
        method: 'POST',
        body: { role },
      });
      setNotice(`Role updated for ${target.fullName}.`);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change role');
    }
  };

  const handleDownloadToggle = async (target: StaffUser) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${target.uid}/download-access`, {
        method: 'POST',
        body: { downloadEnabled: !target.downloadEnabled },
      });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update download access');
    }
  };

  const handleResetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    if (!isValidPassword(resetPasswordVal)) {
      setResetError('Temporary password must be at least 8 characters');
      return;
    }
    try {
      await apiFetch(`/api/admin/users/${resetTarget.uid}/reset-password`, {
        method: 'POST',
        body: { tempPassword: resetPasswordVal },
      });
      setNotice(`Password reset for ${resetTarget.fullName}. They must change it on next sign-in.`);
      setResetTarget(null);
      setResetPasswordVal('');
      await loadUsers();
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Could not reset password');
    }
  };

  return (
    <div className="stack">
      <div className="page-header">
        <h1>Staff Users</h1>
        <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
          Add staff user
        </button>
      </div>

      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {loading ? (
        <p className="muted">Loading users...</p>
      ) : (
        <div className="stack-sm">
          {users.map((u) => (
            <article key={u.uid} className="card stack-sm">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div>
                  <strong>{u.fullName}</strong>{' '}
                  <span className="muted">(@{u.username})</span>
                  <div className="muted">{u.mobile}</div>
                </div>
                <div className="row">
                  <span className={`badge ${u.active ? 'badge-success' : 'badge-danger'}`}>
                    {u.active ? 'Active' : 'Inactive'}
                  </span>
                  <span className="badge badge-accent">{u.role}</span>
                  {u.mustChangePassword && (
                    <span className="badge badge-warning">Temp password</span>
                  )}
                </div>
              </div>

              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div className="row">
                  <label htmlFor={`role-${u.uid}`} className="muted">Role:</label>
                  <select
                    id={`role-${u.uid}`}
                    className="select"
                    style={{ width: 'auto' }}
                    value={u.role}
                    onChange={(e) => void handleRoleChange(u, e.target.value as Role)}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r === 'admin' ? 'Admin' : r === 'sales' ? 'Sales' : 'Support'}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleDownloadToggle(u)}
                  >
                    Downloads: {u.downloadEnabled ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setResetTarget(u);
                      setResetPasswordVal('');
                      setResetError(null);
                    }}
                  >
                    Reset password
                  </button>
                  {u.active ? (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={u.uid === currentUser?.uid}
                      onClick={() => setDeactivateTarget(u)}
                    >
                      Deactivate
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void handleReactivate(u)}
                    >
                      Reactivate
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <UserFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          setNotice('User account created.');
          void loadUsers();
        }}
      />

      <ModalDialog
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset password for ${resetTarget?.fullName ?? ''}`}
      >
        <form className="stack-sm" onSubmit={handleResetSubmit} noValidate>
          {resetError && <div className="alert alert-error" role="alert">{resetError}</div>}
          <div className="field">
            <label htmlFor="reset-temp-pw">New temporary password (min 8 chars)</label>
            <input
              id="reset-temp-pw"
              className="input"
              type="password"
              value={resetPasswordVal}
              onChange={(e) => setResetPasswordVal(e.target.value)}
            />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={() => setResetTarget(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Reset password
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        title={`Deactivate ${deactivateTarget?.fullName ?? ''}?`}
      >
        <div className="stack-sm">
          <p>
            Their active session will end immediately and any assigned leads will move to the
            Unassigned queue.
          </p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={() => setDeactivateTarget(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn-danger" onClick={() => void handleDeactivate()}>
              Deactivate user
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
