/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// `base: './'` keeps asset paths relative so the build works on GitHub Pages
// (served from /riplineracer/) as well as at a domain root.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
