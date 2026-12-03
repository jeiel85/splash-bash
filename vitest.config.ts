import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// vite.config.ts와 같이 package.json 버전을 상수로 넣는다(src/config.ts의 GAME_VERSION)
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  define: { __GAME_VERSION__: JSON.stringify(pkg.version) },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30000,
    // 실제 맵 GLB 로드 + 봇 시뮬레이션 준비가 부하 시 10초를 넘을 수 있다
    hookTimeout: 60000,
  },
});
