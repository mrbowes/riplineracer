/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { execSync } from 'child_process';
import { readFileSync } from 'fs';

// Version shown on the start screen: package.json version + commit + build date.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
let commit = 'dev';
try { commit = execSync('git rev-parse --short HEAD').toString().trim(); } catch { /* not a git checkout */ }
const built = new Date().toISOString().slice(0, 10);

// `base: './'` keeps asset paths relative so the build works on GitHub Pages
// (served from /riplineracer/) as well as at a domain root.
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(`v${pkg.version} · ${commit} · ${built}`),
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
