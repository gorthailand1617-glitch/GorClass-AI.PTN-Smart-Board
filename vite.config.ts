import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const REACT_VENDOR_PACKAGES = [
  'react',
  'react-dom',
  'react-router',
  'react-router-dom',
  'scheduler',
] as const;

/**
 * Resolves manual Rollup chunk names for third-party vendor modules.
 */
export function resolveManualChunk(id: string): string | undefined {
  const norm = id.replace(/\\/g, '/');
  if (!norm.includes('/node_modules/')) {
    return undefined;
  }
  if (norm.includes('/node_modules/pdfjs-dist/')) {
    return 'pdfjs';
  }
  if (
    norm.includes('/node_modules/firebase/') ||
    norm.includes('/node_modules/@firebase/')
  ) {
    return 'firebase';
  }
  if (norm.includes('/node_modules/@supabase/')) {
    return 'supabase';
  }
  if (REACT_VENDOR_PACKAGES.some((pkg) => norm.includes(`/node_modules/${pkg}/`))) {
    return 'react-vendor';
  }
  return undefined;
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: resolveManualChunk,
      },
    },
  },
  server: {
    proxy: {
      '/ws': {
        target: 'ws://127.0.0.1:4173',
        ws: true,
        changeOrigin: true,
      },
      '/api/lan-info': {
        target: 'http://127.0.0.1:4173',
        changeOrigin: true,
      },
    },
  },
});
