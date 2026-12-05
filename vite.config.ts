import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 화면은 src/web 에서 빌드해 dist/web 에 둔다. 서버(src/server)가 그 폴더를 내보낸다.
// pnpm dev:web 으로 화면만 고칠 때는 /api 를 켜 둔 서버로 넘긴다.
export default defineConfig({
  root: 'src/web',
  plugins: [react()],
  build: { outDir: '../../dist/web', emptyOutDir: true },
  server: {
    host: '127.0.0.1',
    port: 4778,
    proxy: { '/api': 'http://127.0.0.1:4777' },
  },
})
