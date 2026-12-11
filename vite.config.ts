import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

// 静的サイトとしてビルドし、GitHub Pages(omosa.katahimo.com)で配信する。
// AI の呼び出しはブラウザから各社 API へ直接行うため、サーバーは持たない。
export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
});
