import { defineConfig, type Plugin } from 'vitest/config';
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

// GitHub Pages serves the app from /<repo-name>/. Change this if the repo is renamed.
const REPO_BASE = '/billetes-hn-demo-web-app/';

/** PyTorch weights may sit next to the .onnx files in public/models/: never ship them. */
function dropPtFiles(): Plugin {
  return {
    name: 'drop-pt-files',
    apply: 'build',
    closeBundle() {
      const dir = join('dist', 'models');
      for (const f of readdirSync(dir, { withFileTypes: true })) {
        if (f.isFile() && f.name.endsWith('.pt')) rmSync(join(dir, f.name));
      }
    },
  };
}

export default defineConfig(({ command }) => ({
  base: command === 'build' ? REPO_BASE : '/',
  plugins: [dropPtFiles()],
  worker: { format: 'es' },
  // ORT ships its own loader and .wasm; pre-bundling breaks its relative URLs.
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
}));
