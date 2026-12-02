import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

/**
 * tools/pack-itch.mjs 가 itch.io HTML zip 제한(https://itch.io/docs/creators/html5)을 묶기 전에 검사하는지.
 * 임시 폴더에 package.json·dist/ 를 만들어 그 폴더에서 스크립트를 돌린다(스크립트는 현재 폴더 기준).
 * 큰 파일은 truncate 로 만든 빈(sparse) 파일이라 디스크를 쓰지 않는다 — 제한 검사는 파일을 읽기 전에 끝나야 한다.
 */
const SCRIPT = resolve('tools/pack-itch.mjs');
const MB = 2 ** 20;
let dir = '';

function project(files: Record<string, number | string>): string {
  dir = mkdtempSync(join(tmpdir(), 'pack-itch-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '9.9.9' }));
  for (const [name, content] of Object.entries(files)) {
    const file = join(dir, 'dist', name);
    mkdirSync(join(file, '..'), { recursive: true });
    if (typeof content === 'string') writeFileSync(file, content);
    else {
      writeFileSync(file, '');
      truncateSync(file, content);
    }
  }
  return dir;
}

const pack = (cwd: string) => spawnSync(process.execPath, [SCRIPT], { cwd, encoding: 'utf8', timeout: 20000 });
const zipOf = (cwd: string) => join(cwd, 'release', 'splash-bash-itch.zip');

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = '';
});

describe('itch 업로드 zip 만들기(tools/pack-itch.mjs)', () => {
  it('제한 안이면 zip 을 만들고 남은 여유를 알려 준다', () => {
    const cwd = project({ 'index.html': '<!doctype html>', 'assets/a.js': 'x'.repeat(1000) });
    const r = pack(cwd);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('2 files');
    expect(r.stdout).toContain('2/1000');
    expect(existsSync(zipOf(cwd))).toBe(true);
  });

  it('파일이 1000개를 넘으면 묶지 않고 실패한다', () => {
    const files: Record<string, string> = { 'index.html': '' };
    for (let i = 0; i < 1000; i++) files[`assets/f${i}.txt`] = '';
    const cwd = project(files);
    const r = pack(cwd);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('파일 1001개 — 최대 1000개');
    expect(existsSync(zipOf(cwd))).toBe(false);
  });

  it('파일 하나가 200MB, 전체가 500MB 를 넘으면 실패한다(읽기 전에)', () => {
    const cwd = project({ 'index.html': '', 'big.bin': 201 * MB, 'a.bin': 150 * MB, 'b.bin': 150 * MB });
    const r = pack(cwd);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('big.bin: 201.0 MB — 파일 하나 최대 200.0 MB');
    expect(r.stderr).toContain('압축을 푼 전체 크기 501.0 MB — 최대 500.0 MB');
    expect(existsSync(zipOf(cwd))).toBe(false);
  });

  it('경로가 240자를 넘으면 실패한다', () => {
    const cwd = project({ 'index.html': '', [`assets/${'d'.repeat(120)}/${'f'.repeat(120)}.js`]: '' });
    const r = pack(cwd);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/경로 \d+자 — 최대 240자/);
  });
});
