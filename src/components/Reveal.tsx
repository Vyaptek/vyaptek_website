import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

type From = 'up' | 'left' | 'right';
const OFFSET: Record<From, { x: number; y: number }> = { up: { x: 0, y: 16 }, left: { x: -32, y: 0 }, right: { x: 32, y: 0 } };

/** 0.45 s duration + at most 0.15 s delay keeps every entrance at or under 600 ms (AC-6.1). */
export const REVEAL_DURATION = 0.45;
export const MAX_REVEAL_DELAY = 0.15;

interface RevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  from?: From;
}

export default function Reveal({ children, className, delay = 0, from = 'up' }: RevealProps) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className} data-reveal="">{children}</div>;
  const o = OFFSET[from];
  return (
    <motion.div
      className={className}
      data-reveal=""
      initial={{ opacity: 0, x: o.x, y: o.y }}
      whileInView={{ opacity: 1, x: 0, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: REVEAL_DURATION, delay: Math.min(delay, MAX_REVEAL_DELAY), ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
