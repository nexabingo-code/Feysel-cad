import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const wasmSrc = path.resolve(
            __dirname,
            'node_modules/@mlightcad/libredwg-web/wasm/libredwg-web.wasm',
          );
          const wasmDestDir = path.resolve(distDir, 'wasm');
          if (fs.existsSync(distDir) && fs.existsSync(wasmSrc)) {
            fs.mkdirSync(wasmDestDir, {recursive: true});
            fs.copyFileSync(wasmSrc, path.join(wasmDestDir, 'libredwg-web.wasm'));
          }
        },
      },
      {
        name: 'serve-libredwg-wasm',
        configureServer(server) {
          server.middlewares.use('/wasm', (req, res, next) => {
            const reqPath = (req.url || '').split('?')[0].replace(/^\/+/, '');
            if (reqPath !== 'libredwg-web.wasm') {
              next();
              return;
            }
            const wasmFile = path.resolve(
              __dirname,
              'node_modules/@mlightcad/libredwg-web/wasm/libredwg-web.wasm',
            );
            if (!fs.existsSync(wasmFile)) {
              next();
              return;
            }
            res.setHeader('Content-Type', 'application/wasm');
            fs.createReadStream(wasmFile).pipe(res);
          });
        },
      },
    ],
    optimizeDeps: {
      exclude: ['@mlightcad/libredwg-web'],
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
