import {
  Activity, Bed, BookOpen, ChartColumn, ChefHat, CreditCard, FlaskConical, Headset, Pill, Printer,
  ReceiptText, Server, Settings, ShieldCheck, Smartphone, Smile, Users, Wallet, WifiOff,
} from 'lucide-react';
import type { ProductConfig, ProductId } from '../types';

export const products: ProductConfig[] = [
  {
    id: 'hms',
    name: 'Vyaptek HMS',
    fullName: 'Vyaptek HMS — Hospital Management System',
    audience: 'For hospitals and clinics',
    tagline: 'Hospital operations from registration to discharge, in one secure system.',
    path: '/hms/',
    hero: {
      title: 'Run your entire hospital from one system',
      subtitle: 'Vyaptek HMS brings patients, OPD, IPD, pharmacy, diagnostics and billing together in one secure, easy-to-use system your staff can learn in days.',
      screenshot: { src: '/products/hms/dashboard.jpg', alt: 'Vyaptek HMS dashboard', width: 1440, height: 900, device: 'desktop' },
    },
    highlights: ['Patient, OPD and IPD management', 'Pharmacy, pathology and radiology', 'Billing, TPA and financial reports'],
    apps: [],
    modulesTitle: 'Every department, connected',
    modulesSubtitle: 'Six integrated modules cover the full patient journey and the back office.',
    modules: [
      { icon: <Users size={22} />, title: 'Patient Management', desc: 'Streamline patient registration, appointments, and history tracking in one unified interface.' },
      { icon: <Activity size={22} />, title: 'OPD Management', desc: 'Efficiently manage Out-Patient Department queues, prescriptions, and follow-ups.' },
      { icon: <Bed size={22} />, title: 'IPD Management', desc: 'Complete In-Patient care tracking from admission to discharge, including bed management.' },
      { icon: <Pill size={22} />, title: 'Pharmacy & Store', desc: 'Integrated inventory control, stock alerts, and billing for hospital pharmacies.' },
      { icon: <FlaskConical size={22} />, title: 'Pathology & Radiology', desc: 'Manage lab tests, generate reports instantly, and link them to patient records.' },
      { icon: <CreditCard size={22} />, title: 'Billing & Finance', desc: 'Automated billing, insurance (TPA) processing, and financial reporting dashboards.' },
    ],
    featuresSubtitle: 'Built with hospitals, for hospitals.',
    features: [
      { icon: <Smile size={22} />, title: 'User-Friendly Interface', desc: 'Designed for medical professionals with minimal training required. Intuitive and fast.' },
      { icon: <ShieldCheck size={22} />, title: 'Stable, Safe & Secure', desc: 'Enterprise-grade security with role-based access control and regular data backups.' },
      { icon: <Settings size={22} />, title: 'Highly Customizable', desc: "Tailor the ERP to fit your hospital's specific workflows and reporting needs." },
      { icon: <Headset size={22} />, title: '24/7 Expert Support', desc: 'Dedicated support team ensuring your hospital operations never face downtime.' },
    ],
    cta: { title: 'See Vyaptek HMS in your hospital', description: 'Book a guided demo and see how HMS fits your workflows.' },
  },
  {
    id: 'pms',
    name: 'Vyaptek PMS',
    fullName: 'Vyaptek PMS — Property Management Software',
    audience: 'For restaurants, sweet shops and bars',
    tagline: 'Billing, KOTs and table ordering that keep working when the internet does not.',
    path: '/pms/',
    hero: {
      title: 'Every counter, table and kitchen in step',
      subtitle: 'Vyaptek PMS is property management software for restaurants, sweet shops and bars. Bill at the counter, take orders at the table on Android phones and send KOTs to the kitchen, all on your own PC and local network.',
      screenshot: { src: '/products/pms/pos.jpg', alt: 'Vyaptek PMS POS order screen', width: 1440, height: 769, device: 'desktop' },
    },
    highlights: ['Counter billing with kitchen order tickets', 'Table orders from Android phones', 'Keeps billing when the internet is down'],
    apps: [
      { name: 'Admin', desc: 'Set up menus, prices, users, devices, printers and backups, and see your reports.',
        screenshot: { src: '/products/pms/admin.jpg', alt: 'Vyaptek PMS Admin app showing the admin panel', width: 1440, height: 851, device: 'desktop' } },
      { name: 'POS', desc: 'Fast counter billing, KOTs to the kitchen and settlement at the counter.',
        screenshot: { src: '/products/pms/pos.jpg', alt: 'Vyaptek PMS POS app showing the counter order screen', width: 1440, height: 769, device: 'desktop' } },
      { name: 'Captain', desc: 'Take table orders on Android phones and send them straight to the kitchen.',
        screenshot: { src: '/products/pms/captain.jpg', alt: 'Vyaptek PMS Captain app on an Android phone', width: 380, height: 856, device: 'phone' } },
    ],
    modulesTitle: 'Everything your outlet runs on',
    modulesSubtitle: 'From the first order to the day-end report, in one system.',
    modules: [
      { icon: <ReceiptText size={22} />, title: 'Counter billing & POS', desc: 'Bill dine-in, takeaway and counter orders in a few taps.' },
      { icon: <ChefHat size={22} />, title: 'Kitchen order tickets (KOT)', desc: 'Orders print in the kitchen the moment they are sent.' },
      { icon: <Smartphone size={22} />, title: 'Captain ordering', desc: 'Captains take orders at the table on Android phones over your Wi-Fi.' },
      { icon: <BookOpen size={22} />, title: 'Menu & masters', desc: 'Manage categories, items, prices, add-ons and availability in one place.' },
      { icon: <Wallet size={22} />, title: 'Billing & settlement', desc: 'Settle bills by cash, card or UPI, split payments and close the day cleanly.' },
      { icon: <ChartColumn size={22} />, title: 'Reports', desc: 'Sales, item and day-end reports, exportable to Excel and PDF.' },
    ],
    featuresSubtitle: 'Built for busy counters and kitchens.',
    features: [
      { icon: <WifiOff size={22} />, title: 'Works without internet', desc: 'Runs on your own PC and local network, so billing keeps going when the internet is down.' },
      { icon: <Server size={22} />, title: 'Your data stays with you', desc: "Everything is stored on your outlet's PC, with automatic daily backups." },
      { icon: <Printer size={22} />, title: 'Printing you can trust', desc: 'Kitchen and bill printing is queued and retried, so no order slips through.' },
      { icon: <Smile size={22} />, title: 'Simple for every shift', desc: 'PIN login and a clean layout make new staff productive on day one.' },
    ],
    cta: { title: 'See Vyaptek PMS at your counter', description: 'Book a demo for your restaurant, sweet shop or bar.' },
  },
];

export function getProduct(id: ProductId): ProductConfig {
  const product = products.find((p) => p.id === id);
  if (!product) throw new Error(`Unknown product ${id}`);
  return product;
}
