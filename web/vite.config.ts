import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@app': resolve(__dirname, 'src/app'),
      '@pages': resolve(__dirname, 'src/pages'),
      '@widgets': resolve(__dirname, 'src/widgets'),
      '@features': resolve(__dirname, 'src/features'),
      '@entities': resolve(__dirname, 'src/entities'),
      '@shared': resolve(__dirname, 'src/shared'),
    },
  },
  server: {
    port: 5173,
    fs: {
      allow: ['..'],
    },
    proxy: {
      '/api': 'http://127.0.0.1:8080',
      '/s': 'http://127.0.0.1:8080',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@codemirror/') || id.includes('node_modules/@lezer/')) return 'codemirror';
          if (id.includes('node_modules')) return 'vendor';
          if (id.includes('/entities/query-cache/')) return 'mod-query-cache';
          if (id.includes('/entities/event-loop/')) return 'mod-event-loop';
          if (id.includes('/entities/react-rendering/')) return 'mod-react-rendering';
          if (id.includes('/entities/http-cache/')) return 'mod-http-cache';
          if (id.includes('/entities/critical-rendering-path/')) return 'mod-crp';
          if (id.includes('/entities/async-races/')) return 'mod-async-races';
          if (id.includes('/entities/memory-storage-workers/')) return 'mod-memory-workers';
        },
      },
    },
  },
});
