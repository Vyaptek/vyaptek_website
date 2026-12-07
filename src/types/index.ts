import type { ReactNode } from 'react';

export type ProductId = 'hms' | 'pms';
export type PageId = 'home' | ProductId | 'not-found';
export type EnquiryProduct = ProductId | 'both';

export interface FeatureItem {
  icon: ReactNode;
  title: string;
  desc: string;
}

export interface Screenshot {
  src: string;
  alt: string;
  width: number;
  height: number;
  device: 'desktop' | 'phone';
}

export interface ProductApp {
  name: string;
  desc: string;
  screenshot: Screenshot;
}

export interface ProductConfig {
  id: ProductId;
  name: string;
  fullName: string;
  audience: string;
  tagline: string;
  path: string;
  hero: { title: string; subtitle: string; screenshot: Screenshot };
  highlights: string[];
  apps: ProductApp[];
  modulesTitle: string;
  modulesSubtitle: string;
  modules: FeatureItem[];
  featuresSubtitle: string;
  features: FeatureItem[];
  cta: { title: string; description: string };
}
