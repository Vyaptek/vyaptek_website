import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check } from 'lucide-react';
import Reveal from '../components/Reveal';
import DeviceFrame from '../components/DeviceFrame';
import CallToAction from '../components/CallToAction';
import ProductSwitcher from '../components/ProductSwitcher';
import Features from '../sections/Features';
import { getProduct, products } from '../data/products';
import { whyVyaptek } from '../data/site';
import type { EnquiryProduct, ProductId } from '../types';
import './pages.css';

interface HomePageProps {
  selected: ProductId;
  onSelect: (id: ProductId) => void;
  onOpenEnquiry: (product: EnquiryProduct | null) => void;
}

export default function HomePage({ selected, onSelect, onOpenEnquiry }: HomePageProps) {
  const reduce = useReducedMotion();
  const hms = getProduct('hms');
  const pms = getProduct('pms');
  const current = getProduct(selected);

  return (
    <>
      <section className="hero home-hero">
        <div className="hero-glow" aria-hidden="true" />
        <div className="container hero-grid">
          <div className="hero-text">
            <p className="eyebrow">Vyaptek</p>
            <h1>Software that keeps hospitals and restaurants running</h1>
            <p className="lead">
              Vyaptek HMS runs hospitals from registration to discharge. Vyaptek PMS runs billing, KOTs and table orders
              for restaurants, sweet shops and bars. Both are simple, secure and dependable.
            </p>
            <div className="hero-actions">
              <button type="button" className="btn btn-primary" onClick={() => onOpenEnquiry(null)}>
                Request a demo <ArrowRight size={18} aria-hidden="true" />
              </button>
              <a className="btn btn-ghost" href="#products">Explore products</a>
            </div>
          </div>
          <div className="home-collage" aria-hidden="true">
            <div data-theme="hms" className="collage-back"><DeviceFrame shot={{ ...hms.hero.screenshot, alt: '' }} priority /></div>
            <div data-theme="pms" className="collage-front float"><DeviceFrame shot={{ ...pms.hero.screenshot, alt: '' }} priority /></div>
          </div>
        </div>
      </section>

      <section id="products" className="section">
        <div className="container">
          <Reveal className="section-head center">
            <p className="eyebrow">Products</p>
            <h2>Two products, one standard of reliability</h2>
          </Reveal>
          <ul className="product-cards">
            {products.map((p, i) => (
              <li key={p.id} data-testid="product-card" data-theme={p.id} className="product-card">
                <Reveal delay={i * 0.08} className="product-card-inner">
                  <p className="eyebrow">{p.audience}</p>
                  <h3>{p.name}</h3>
                  <p>{p.tagline}</p>
                  <a className="btn btn-ghost" href={p.path}>View {p.name} <ArrowRight size={18} aria-hidden="true" /></a>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="showcase" className="section showcase">
        <div className="container">
          <Reveal className="section-head center">
            <p className="eyebrow">See it in action</p>
            <h2>Pick a product to preview</h2>
          </Reveal>
          <div className="showcase-switcher">
            <ProductSwitcher products={products} selected={selected} onSelect={onSelect} />
          </div>
          <p className="sr-only" aria-live="polite">Showing {current.name}</p>
          <div id="showcase-panel" role="tabpanel" aria-labelledby={`tab-${selected}`}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={selected}
                className="showcase-panel"
                initial={reduce ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -12 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                <div>
                  <p className="eyebrow">{current.audience}</p>
                  <h3 className="showcase-title">{current.name}</h3>
                  <p>{current.tagline}</p>
                  <ul className="showcase-list">
                    {current.highlights.map((h) => (
                      <li key={h}><Check size={18} aria-hidden="true" /> {h}</li>
                    ))}
                  </ul>
                  <a className="btn btn-primary" href={current.path}>View {current.name} <ArrowRight size={18} aria-hidden="true" /></a>
                </div>
                <DeviceFrame shot={current.hero.screenshot} />
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </section>

      <Features id="why" eyebrow="Why Vyaptek" title="Built to be relied on" subtitle="The same standards go into every Vyaptek product." items={whyVyaptek} />
      <CallToAction title="See Vyaptek in action" description="Tell us about your hospital or outlet and we'll set up a demo." onOpen={() => onOpenEnquiry(null)} />
    </>
  );
}
