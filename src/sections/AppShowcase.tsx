import Reveal from '../components/Reveal';
import DeviceFrame from '../components/DeviceFrame';
import type { ProductApp } from '../types';
import './AppShowcase.css';

const FROM = ['left', 'up', 'right'] as const;

export default function AppShowcase({ apps }: { apps: ProductApp[] }) {
  return (
    <section id="apps" className="section apps">
      <div className="container">
        <Reveal className="section-head center">
          <p className="eyebrow">Three apps, one system</p>
          <h2>Admin, POS and Captain work together</h2>
          <p>Set up once in Admin, bill at the counter with POS and take table orders on phones with Captain.</p>
        </Reveal>
        <ul className="apps-stage">
          {apps.map((app, i) => (
            <li key={app.name} className={`apps-item apps-item-${app.screenshot.device}`}>
              <Reveal from={FROM[i % FROM.length]} delay={i * 0.075}>
                <DeviceFrame shot={app.screenshot} />
                <h3>{app.name}</h3>
                <p>{app.desc}</p>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
