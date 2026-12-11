import { defineConfig } from 'vitest/config';

// GitHub Pages serves the app from /<repo-name>/. Change this if the repo is renamed.
const REPO_BASE = '/billetes-hn-demo-web-app/';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? REPO_BASE : '/',
  worker: { format: 'es' },
  // ORT ships its own loader and .wasm; pre-bundling breaks its relative URLs.
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
}));
