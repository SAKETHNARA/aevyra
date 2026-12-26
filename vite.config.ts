import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(ROOT_DIR, 'frontend');

export default defineConfig(({command}) => {
  const publicEnvPrefixes = ['VITE_SUPABASE_', 'VITE_ADVANCED_COLLABORATION', 'VITE_API_BASE_URL'];
  if (command === 'serve') {
    publicEnvPrefixes.push('VITE_GOOGLE_MAPS_', 'VITE_ENABLE_LIVE_MAPS');
  }

  return {
    root: FRONTEND_DIR,
    envDir: ROOT_DIR,
    // Expose Maps variables only to the local dev server, never to production builds.
    envPrefix: publicEnvPrefixes,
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
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(FRONTEND_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      outDir: path.resolve(ROOT_DIR, 'dist'),
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/three/') || id.includes('@react-three')) return 'vendor-three';
            if (id.includes('@vis.gl/react-google-maps')) return 'vendor-maps';
            if (id.includes('/motion/') || id.includes('framer-motion')) return 'vendor-motion';
            if (id.includes('/react-router') || id.includes('/react-dom/') || id.includes('/react/')) {
              return 'vendor-react';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(FRONTEND_DIR, 'src'),
      },
    },
    server: {
      host: '127.0.0.1',
      allowedHosts: ['localhost', '127.0.0.1'],
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
