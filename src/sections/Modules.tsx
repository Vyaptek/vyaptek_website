import Reveal from '../components/Reveal';
import type { FeatureItem } from '../types';
import './Modules.css';

interface ModulesProps {
  title: string;
  subtitle: string;
  items: FeatureItem[];
}

export default function Modules({ title, subtitle, items }: ModulesProps) {
  return (
    <section id="modules" className="section">
      <div className="container">
        <Reveal className="section-head">
          <p className="eyebrow">Modules</p>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </Reveal>
        <ul className="bento">
          {items.map((item, i) => (
            <li key={item.title} data-testid="module-card">
              <Reveal delay={(i % 3) * 0.05} className="card bento-card">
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
