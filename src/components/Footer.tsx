import { Mail } from 'lucide-react';
import { CONTACT_EMAIL } from '../data/site';
import { products } from '../data/products';
import './Footer.css';

const PORTAL_URL = import.meta.env.VITE_PORTAL_URL || 'https://portal.vyaptek.com';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <a href="/" className="brand">
            <img src="/Vyaptek_logo.svg" alt="" width={28} height={28} />
            <span>Vyaptek</span>
          </a>
          <p>Dependable software for hospitals, restaurants, sweet shops and bars.</p>
        </div>
        <nav aria-label="Products" className="footer-col">
          <h2 className="footer-title">Products</h2>
          <ul>
            {products.map((p) => <li key={p.id}><a href={p.path}>{p.name}</a></li>)}
          </ul>
        </nav>
        <div className="footer-col">
          <h2 className="footer-title">Contact</h2>
          <ul>
            <li><a href={`mailto:${CONTACT_EMAIL}`}><Mail size={16} aria-hidden="true" /> {CONTACT_EMAIL}</a></li>
          </ul>
        </div>
      </div>
      <div className="container footer-bottom">
        <p>© {new Date().getFullYear()} Vyaptek. All rights reserved.</p>
        <a href={PORTAL_URL} className="footer-staff-link">Staff sign-in</a>
      </div>
    </footer>
  );
}
