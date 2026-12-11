import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root,
  plugins: [react()],
  build: { outDir: path.join(root, 'dist') },
  server: {
    port: 5173,
    // 开发时把接口请求转发到服务端
    proxy: { '/api': 'http://localhost:3000' },
  },
});
