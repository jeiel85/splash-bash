import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// 메뉴에 보이는 버전은 package.json 값을 빌드 때 상수로 넣는다(#4). package.json을 import하면
// 파일이 번들에 실려 라이선스 고지 검사가 출처 모를 모듈로 막는다.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  base: './',
  define: { __GAME_VERSION__: JSON.stringify(pkg.version) },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
  server: { host: '127.0.0.1', port: 5317, strictPort: true },
});
