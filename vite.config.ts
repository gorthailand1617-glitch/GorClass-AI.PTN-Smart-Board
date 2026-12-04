import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
