import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// https://vitejs.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    preserveSymlinks: true,
    alias: {
      'flow-sdk': path.resolve(__dirname, 'src/flow-sdk.ts'),
      '@': path.resolve(__dirname, 'src')
    }
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('xlsx')) return 'xlsx-vendor';
            if (id.includes('react-dom') || id.includes('/react/') || id.includes('\\react\\')) {
              return 'react-vendor';
            }
          }
          if (id.includes('src/constants.ts') || id.includes('src\\constants.ts')) {
            return 'catalog-data';
          }
        }
      }
    }
  },
  server: {
    host: '0.0.0.0', // Allow access across local WiFi network (phone/tablet access)
    port: 3000
  }
});
