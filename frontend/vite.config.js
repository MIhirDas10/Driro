import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // Same address as the website, so the login cookie works as it does online.
    proxy: { '/api': 'http://localhost:4000' },
  },
});
