import { defineConfig } from 'vite';

export default defineConfig({
  assetsInclude: ['**/*.shu'],
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
