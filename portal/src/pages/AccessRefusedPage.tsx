import { Link } from 'react-router-dom';
import { useAuth, homePathForRole } from '../auth/AuthContext';

export default function AccessRefusedPage() {
  const { user } = useAuth();
  return (
    <div className="card stack" style={{ maxWidth: 480, marginInline: 'auto' }}>
      <h1 style={{ fontSize: '1.375rem' }}>Access refused</h1>
      <p className="muted">You do not have permission to open this page.</p>
      {user && (
        <div>
          <Link to={homePathForRole(user.role)} className="btn btn-primary">
            Go to my home
          </Link>
        </div>
      )}
    </div>
  );
}
