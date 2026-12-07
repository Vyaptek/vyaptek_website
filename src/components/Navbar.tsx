import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { PageId } from '../types';
import './Navbar.css';

const LINKS: { id: PageId; label: string; href: string }[] = [
  { id: 'home', label: 'Home', href: '/' },
  { id: 'hms', label: 'HMS', href: '/hms/' },
  { id: 'pms', label: 'PMS', href: '/pms/' },
];

interface NavbarProps {
  current: PageId;
  onOpenEnquiry: () => void;
}

export default function Navbar({ current, onOpenEnquiry }: NavbarProps) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`navbar${scrolled ? ' is-scrolled' : ''}`}>
      <a className="skip-link" href="#main">Skip to content</a>
      <div className="container nav-inner">
        <a href="/" className="brand">
          <img src="/Vyaptek_logo.svg" alt="" width={32} height={32} />
          <span>Vyaptek</span>
        </a>
        <button
          type="button"
          className="nav-toggle"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="main-nav"
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
        </button>
        <nav id="main-nav" aria-label="Main" className={`nav${open ? ' is-open' : ''}`}>
          <ul className="nav-links">
            {LINKS.map((l) => (
              <li key={l.id}>
                <a href={l.href} className="nav-link" aria-current={current === l.id ? 'page' : undefined}>{l.label}</a>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => { setOpen(false); onOpenEnquiry(); }}>
            Request a demo
          </button>
        </nav>
      </div>
    </header>
  );
}
