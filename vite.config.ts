import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 화면은 src/web 에서 빌드해 dist/web 에 둔다. 서버(src/server)가 그 폴더를 내보낸다.
// pnpm dev:web 으로 화면만 고칠 때는 /api 를 켜 둔 서버로 넘긴다.
export default defineConfig({
  root: 'src/web',
  plugins: [react()],
  // 지도 화면(maplibre)은 지도에 들어갈 때만 따로 받는 큰 파일이다(약 1.1MB). 내 컴퓨터에서만 여니 경고 기준을 그에 맞춘다
  build: { outDir: '../../dist/web', emptyOutDir: true, chunkSizeWarningLimit: 1200 },
  server: {
    host: '127.0.0.1',
    port: 4778,
    proxy: { '/api': 'http://127.0.0.1:4777' },
  },
})
