import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        // Runtime swap: every 'firebase/firestore' import in src/ is
        // served by the Turso-backed REST shim instead of the Firebase
        // SDK (see src/lib/firestoreShim.ts). TypeScript still
        // type-checks against the real firebase types (devDependency).
        'firebase/firestore': path.resolve(__dirname, 'src/lib/firestoreShim.ts'),
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      hmr: process.env.DISABLE_HMR !== 'true',
      proxy: {
        // All API traffic (auth + data) goes to the Turso-backed
        // Express server — same-origin from the browser's view.
        '/api': {
          target: process.env.API_PROXY_TARGET || 'http://127.0.0.1:4001',
          changeOrigin: true,
        },
      },
    },
    build: {
      // Split heavy vendors so public visitors don't download the
      // admin panel / charts / markdown stack with the landing page.
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
          },
        },
      },
    },
  };
});
