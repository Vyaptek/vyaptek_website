import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, homePathForRole, useAuth } from './auth/AuthContext';
import { RequireAuth, RequireRole } from './auth/Guards';
import Shell from './components/Shell';
import LoginPage from './pages/LoginPage';
import ChangePasswordPage from './pages/ChangePasswordPage';
import AccountPage from './pages/AccountPage';
import MyAgendaPage from './pages/agenda/MyAgendaPage';
import MyLeadsPage from './pages/leads/MyLeadsPage';
import LeadFormPage from './pages/leads/LeadFormPage';
import LeadDetailPage from './pages/leads/LeadDetailPage';
import DownloadsPage from './pages/DownloadsPage';

const TeamPage = lazy(() => import('./pages/admin/TeamPage'));
const PersonAgendaPage = lazy(() => import('./pages/admin/PersonAgendaPage'));
const AllLeadsPage = lazy(() => import('./pages/admin/AllLeadsPage'));
const ReleaseRequestsPage = lazy(() => import('./pages/admin/ReleaseRequestsPage'));
const UsersPage = lazy(() => import('./pages/admin/UsersPage'));
const AuditLogPage = lazy(() => import('./pages/admin/AuditLogPage'));
const DownloadLogPage = lazy(() => import('./pages/admin/DownloadLogPage'));

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={homePathForRole(user.role)} replace />;
}

function ShellOutlet() {
  return (
    <Shell>
      <Suspense fallback={<p className="muted">Loading page...</p>}>
        <Outlet />
      </Suspense>
    </Shell>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route element={<RequireAuth />}>
            <Route path="/change-password" element={<ChangePasswordPage />} />
            <Route element={<ShellOutlet />}>
              <Route path="/" element={<HomeRedirect />} />
              <Route path="/downloads" element={<DownloadsPage />} />
              <Route path="/account" element={<AccountPage />} />

              <Route element={<RequireRole roles={['sales', 'support']} />}>
                <Route path="/agenda" element={<MyAgendaPage />} />
              </Route>

              <Route element={<RequireRole roles={['sales', 'admin']} />}>
                <Route path="/leads" element={<MyLeadsPage />} />
                <Route path="/leads/new" element={<LeadFormPage />} />
                <Route path="/leads/:id" element={<LeadDetailPage />} />
              </Route>

              <Route element={<RequireRole roles={['admin']} />}>
                <Route path="/admin/team" element={<TeamPage />} />
                <Route path="/admin/team/:uid" element={<PersonAgendaPage />} />
                <Route path="/admin/leads" element={<AllLeadsPage />} />
                <Route path="/admin/releases" element={<ReleaseRequestsPage />} />
                <Route path="/admin/users" element={<UsersPage />} />
                <Route path="/admin/downloads" element={<DownloadLogPage />} />
                <Route path="/admin/audit" element={<AuditLogPage />} />
              </Route>

              <Route path="*" element={<HomeRedirect />} />
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
