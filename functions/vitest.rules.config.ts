import { defineConfig } from 'vitest/config';

export default defineConfig({
  css: {
    postcss: {},
  },
  test: {
    environment: 'node',
    include: ['src/rules.e2e.test.ts'],
  },
});
