import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 3000,
    host: true,
    open: false,
    hmr: {
      clientPort: 3000,
    },
  },
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('react') || id.includes('scheduler') || id.includes('react-dom')) {
              return 'react-vendor';
            }
            if (id.includes('tone')) {
              return 'audio-engine';
            }
            if (id.includes('@supabase')) {
              return 'supabase-client';
            }
            if (id.includes('lamejs') || id.includes('tus-js-client')) {
              return 'media-tools';
            }
            if (id.includes('lucide-react')) {
              return 'ui-helpers';
            }
          }
        },
      },
    },
  },
});
