import { defineConfig } from 'vitest/config'

// 테스트는 저장소 뿌리에서 돈다(화면 빌드 설정의 root와 따로)
export default defineConfig({
  test: { root: '.', include: ['test/**/*.test.ts'] },
})
