import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Lokal ishlab chiqishda /api so'rovlari scripts/dev-api.js ga boradi
  server: { proxy: { '/api': `http://localhost:${process.env.API_PORT || 3001}` } },
});
