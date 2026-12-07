import { ArrowRight } from 'lucide-react';
import Reveal from './Reveal';
import './CallToAction.css';

interface CallToActionProps {
  title: string;
  description: string;
  onOpen: () => void;
}

export default function CallToAction({ title, description, onOpen }: CallToActionProps) {
  return (
    <section className="section">
      <div className="container">
        <Reveal className="cta">
          <h2>{title}</h2>
          <p>{description}</p>
          <button type="button" className="btn btn-primary" onClick={onOpen}>
            Request a demo <ArrowRight size={18} aria-hidden="true" />
          </button>
        </Reveal>
      </div>
    </section>
  );
}
