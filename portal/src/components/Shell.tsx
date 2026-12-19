import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  ClipboardList,
  Download,
  History,
  LogOut,
  Menu,
  PlusCircle,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth, homePathForRole } from '../auth/AuthContext';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
}

export default function Shell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  if (!user) return null;

  const navItems: NavItem[] = [];
  if (user.role === 'sales') {
    navItems.push(
      { to: '/agenda', label: 'My Agenda', icon: <CalendarDays size={18} aria-hidden="true" /> },
      { to: '/leads', label: 'My Leads', icon: <ClipboardList size={18} aria-hidden="true" /> },
      { to: '/leads/new', label: 'Add Lead', icon: <PlusCircle size={18} aria-hidden="true" /> },
    );
  } else if (user.role === 'support') {
    navItems.push({
      to: '/agenda',
      label: 'My Agenda',
      icon: <CalendarDays size={18} aria-hidden="true" />,
    });
  } else if (user.role === 'admin') {
    navItems.push(
      { to: '/admin/team', label: 'Team', icon: <Users size={18} aria-hidden="true" /> },
      { to: '/admin/leads', label: 'All Leads', icon: <ClipboardList size={18} aria-hidden="true" /> },
      { to: '/leads/new', label: 'Add Lead', icon: <PlusCircle size={18} aria-hidden="true" /> },
      { to: '/admin/releases', label: 'Release Requests', icon: <UserCheck size={18} aria-hidden="true" /> },
      { to: '/admin/users', label: 'Users', icon: <Users size={18} aria-hidden="true" /> },
      { to: '/admin/downloads', label: 'Download Log', icon: <History size={18} aria-hidden="true" /> },
      { to: '/admin/audit', label: 'Audit Log', icon: <ShieldCheck size={18} aria-hidden="true" /> },
    );
  }
  navItems.push(
    { to: '/downloads', label: 'Downloads', icon: <Download size={18} aria-hidden="true" /> },
    { to: '/account', label: 'Account', icon: <UserCheck size={18} aria-hidden="true" /> },
  );

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="portal-layout">
      <header className="topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="btn btn-ghost btn-sm menu-toggle"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
          <NavLink
            to={homePathForRole(user.role)}
            className="brand-link"
            onClick={() => setMenuOpen(false)}
          >
            <img className="brand-mark" src="/Vyaptek_logo.svg" alt="" width={28} height={28} />
            <span>Vyaptek Portal</span>
          </NavLink>
        </div>
        <div className="topbar-right">
          <span className="user-pill">
            {user.fullName} <span className="badge badge-accent">{user.role}</span>
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleSignOut}>
            <LogOut size={16} aria-hidden="true" />
            <span className="signout-label">Sign out</span>
          </button>
        </div>
      </header>

      <div className="portal-body">
        <nav className={`sidebar${menuOpen ? ' open' : ''}`} aria-label="Portal">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/leads'}
              className="nav-item"
              onClick={() => setMenuOpen(false)}
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <main className="portal-main">{children}</main>
      </div>
    </div>
  );
}
