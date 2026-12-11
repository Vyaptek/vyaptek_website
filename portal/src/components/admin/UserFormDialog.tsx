import { useState, type FormEvent } from 'react';
import { ROLES, type Role } from '@shared/types';
import { validateCreateUserInput } from '@shared/validation';
import { apiFetch, ApiError } from '../../lib/api';
import ModalDialog from '../ModalDialog';

interface UserFormDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export default function UserFormDialog({ open, onClose, onCreated }: UserFormDialogProps) {
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [mobile, setMobile] = useState('');
  const [role, setRole] = useState<Role>('sales');
  const [tempPassword, setTempPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    const localErrors = validateCreateUserInput({
      fullName,
      username,
      mobile,
      role,
      tempPassword,
    });
    if (Object.keys(localErrors).length > 0) {
      setErrors(localErrors as Record<string, string>);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: { fullName: fullName.trim(), username: username.trim(), mobile: mobile.trim(), role, tempPassword },
      });
      setFullName('');
      setUsername('');
      setMobile('');
      setRole('sales');
      setTempPassword('');
      onCreated();
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setErrors({ username: err.message });
      } else {
        setGeneralError(err instanceof Error ? err.message : 'Could not create user');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog open={open} onClose={onClose} title="Create staff account">
      <form className="stack-sm" onSubmit={handleSubmit} noValidate>
        {generalError && <div className="alert alert-error" role="alert">{generalError}</div>}
        <div className="field">
          <label htmlFor="u-fullName">Full name</label>
          <input
            id="u-fullName"
            className="input"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
          {errors.fullName && <p className="field-error">{errors.fullName}</p>}
        </div>
        <div className="field">
          <label htmlFor="u-username">Username</label>
          <input
            id="u-username"
            className="input"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          {errors.username && <p className="field-error">{errors.username}</p>}
        </div>
        <div className="field">
          <label htmlFor="u-mobile">Mobile number (10 digits)</label>
          <input
            id="u-mobile"
            className="input"
            inputMode="numeric"
            maxLength={10}
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
          />
          {errors.mobile && <p className="field-error">{errors.mobile}</p>}
        </div>
        <div className="field">
          <label htmlFor="u-role">Role</label>
          <select
            id="u-role"
            className="select"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r === 'admin' ? 'Admin' : r === 'sales' ? 'Sales' : 'Support'}
              </option>
            ))}
          </select>
          {errors.role && <p className="field-error">{errors.role}</p>}
        </div>
        <div className="field">
          <label htmlFor="u-password">Temporary password (min 8 chars)</label>
          <input
            id="u-password"
            className="input"
            type="password"
            value={tempPassword}
            onChange={(e) => setTempPassword(e.target.value)}
          />
          {errors.tempPassword && <p className="field-error">{errors.tempPassword}</p>}
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Creating...' : 'Create user'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
