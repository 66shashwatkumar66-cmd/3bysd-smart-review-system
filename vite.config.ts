import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const currentDir = typeof import.meta.dirname !== 'undefined'
  ? import.meta.dirname
  : path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(currentDir, '.'),
      },
    },
    build: {
      chunkSizeWarningLimit: 800,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('/@firebase/auth/') || id.includes('/firebase/auth/')) {
                return 'vendor-firebase-auth';
              }
              if (id.includes('firebase')) {
                return 'vendor-firebase';
              }
              if (id.includes('lucide-react')) {
                return 'vendor-icons';
              }
              // QR generation is admin-only; keep it out of the shared vendor
              // chunk so the public review route does not download it.
              if (
                id.includes('/node_modules/qrcode/') ||
                id.includes('/node_modules/dijkstrajs/') ||
                id.includes('/node_modules/pngjs/')
              ) {
                return 'vendor-qrcode';
              }
              if (id.includes('react') || id.includes('react-dom') || id.includes('scheduler')) {
                return 'vendor-react';
              }
              return 'vendor';
            }
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio / Cloud Run preview environments where WS upgrade tunnels are unavailable.
      hmr: process.env.DISABLE_HMR === 'true' || Boolean(process.env.K_SERVICE) ? false : true,
      watch: process.env.DISABLE_HMR === 'true' || Boolean(process.env.K_SERVICE) ? null : {},
    },
  };
});
