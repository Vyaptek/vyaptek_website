import Reveal from '../components/Reveal';
import type { FeatureItem } from '../types';
import './Features.css';

interface FeaturesProps {
  id?: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  items: FeatureItem[];
}

export default function Features({ id = 'features', eyebrow, title, subtitle, items }: FeaturesProps) {
  return (
    <section id={id} className="section features">
      <div className="container">
        <Reveal className="section-head">
          <p className="eyebrow">{eyebrow}</p>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </Reveal>
        <ul className="features-grid">
          {items.map((item, i) => (
            <li key={item.title} data-testid="feature-card">
              <Reveal delay={i * 0.05} className="feature">
                <span className="icon-chip" aria-hidden="true">{item.icon}</span>
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
