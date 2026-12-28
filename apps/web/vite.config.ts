import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Read the shared root .env. Only names starting with VITE_ reach the browser.
  envDir: '../../',
  // The API allows exactly this origin, so fail instead of moving to another port.
  server: {
    port: 5173,
    strictPort: true,
    // The browser tests write their own build here, which must not reload an open dashboard.
    watch: { ignored: ['**/dist-e2e/**', '**/test-results/**'] },
  },
});
