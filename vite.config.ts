import { defineConfig, type Plugin } from 'vitest/config';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { APP_NAME } from './src/i18n/es';

// GitHub Pages serves the app from /<repo-name>/. Change this if the repo is renamed.
const REPO_BASE = '/billetes-hn-demo-web-app/';
const APP_VERSION = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version;
const THEME = '#000000';

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

/** PyTorch weights may sit next to the .onnx files in public/models/: never ship them. */
function dropPtFiles(): Plugin {
  return {
    name: 'drop-pt-files',
    apply: 'build',
    closeBundle() {
      for (const f of listFiles(join('dist', 'models'))) if (f.endsWith('.pt')) rmSync(f);
    },
  };
}

/**
 * PWA: title + manifest + icons in index.html, manifest.webmanifest (name from
 * APP_NAME, the single source of the app name), and sw.js with the list of
 * files to precache and a content hash as cache version.
 */
function pwa(): Plugin {
  return {
    name: 'billetes-pwa',
    transformIndexHtml(html) {
      return html.replace('<title></title>', `<title>${APP_NAME}</title>`).replace(
        '</head>',
        `  <link rel="manifest" href="manifest.webmanifest" />
    <link rel="icon" href="icons/icon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="icons/icon-192.png" />
  </head>`,
      );
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.webmanifest',
        source: JSON.stringify(
          {
            name: APP_NAME,
            short_name: APP_NAME,
            lang: 'es-HN',
            start_url: './',
            scope: './',
            display: 'standalone',
            orientation: 'portrait',
            background_color: THEME,
            theme_color: THEME,
            icons: [
              { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
              { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
              { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
          },
          null,
          2,
        ),
      });
    },
    closeBundle: {
      order: 'post',
      handler() {
        if (!statSync('dist', { throwIfNoEntry: false })) return;
        const files = listFiles('dist')
          .map((f) => relative('dist', f).split(sep).join('/'))
          .filter((f) => f !== 'sw.js' && !f.endsWith('.onnx') && !f.endsWith('.pt') && !f.endsWith('.map'))
          .sort();
        const template = readFileSync('src/sw/sw-template.js', 'utf8');
        const hash = createHash('sha256').update(template);
        for (const f of files) hash.update(f).update(readFileSync(join('dist', f)));
        const version = `${APP_VERSION}-${hash.digest('hex').slice(0, 12)}`;
        const precache = files.map((f) => (f === 'index.html' ? './' : f));
        if (!precache.includes('index.html')) precache.push('index.html');
        const sw = template
          .replace('__CACHE_VERSION__', version)
          .replace('__PRECACHE_URLS__', JSON.stringify(precache));
        writeFileSync(join('dist', 'sw.js'), sw);
        console.log(`sw.js: ${precache.length} files precached, version ${version}`);
      },
    },
  };
}

export default defineConfig(({ command }) => ({
  base: command === 'build' ? REPO_BASE : '/',
  plugins: [dropPtFiles(), pwa()],
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  worker: { format: 'es' },
  // ORT ships its own loader and .wasm; pre-bundling breaks its relative URLs.
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
}));
