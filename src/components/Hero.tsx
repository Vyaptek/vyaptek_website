import { ArrowRight } from 'lucide-react';
import DeviceFrame from './DeviceFrame';
import type { ProductConfig } from '../types';
import './Hero.css';

interface HeroProps {
  product: ProductConfig;
  onOpenEnquiry: () => void;
}

export default function Hero({ product, onOpenEnquiry }: HeroProps) {
  return (
    <section className="hero">
      <div className="hero-glow" aria-hidden="true" />
      <div className="container hero-grid">
        <div className="hero-text">
          <p className="eyebrow">{product.fullName}</p>
          <h1>{product.hero.title}</h1>
          <p className="lead">{product.hero.subtitle}</p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary" onClick={onOpenEnquiry}>
              Request a demo <ArrowRight size={18} aria-hidden="true" />
            </button>
            <a className="btn btn-ghost" href="#modules">Explore modules</a>
          </div>
        </div>
        <div className="hero-visual">
          <DeviceFrame shot={product.hero.screenshot} priority className="float" />
        </div>
      </div>
    </section>
  );
}
