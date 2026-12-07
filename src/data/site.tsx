import { Headset, Settings, ShieldCheck } from 'lucide-react';
import type { FeatureItem } from '../types';

export const CONTACT_EMAIL = 'info@vyaptek.com';

export const whyVyaptek: FeatureItem[] = [
  { icon: <ShieldCheck size={22} />, title: 'Stable, safe and secure', desc: 'Role-based access, audit trails and regular backups protect your data.' },
  { icon: <Settings size={22} />, title: 'Fits how you work', desc: 'Configurable workflows, masters and reports for your teams.' },
  { icon: <Headset size={22} />, title: 'Support that shows up', desc: 'Our team installs, trains your staff and supports you after go-live.' },
];
