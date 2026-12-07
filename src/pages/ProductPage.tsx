import Hero from '../components/Hero';
import CallToAction from '../components/CallToAction';
import Modules from '../sections/Modules';
import Features from '../sections/Features';
import AppShowcase from '../sections/AppShowcase';
import type { ProductConfig } from '../types';

interface ProductPageProps {
  product: ProductConfig;
  onOpenEnquiry: () => void;
}

export default function ProductPage({ product, onOpenEnquiry }: ProductPageProps) {
  return (
    <>
      <Hero product={product} onOpenEnquiry={onOpenEnquiry} />
      {product.apps.length > 0 && <AppShowcase apps={product.apps} />}
      <Modules title={product.modulesTitle} subtitle={product.modulesSubtitle} items={product.modules} />
      <Features eyebrow="Why choose us" title={`Why ${product.name}`} subtitle={product.featuresSubtitle} items={product.features} />
      <CallToAction title={product.cta.title} description={product.cta.description} onOpen={onOpenEnquiry} />
    </>
  );
}
