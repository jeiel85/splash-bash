import { describe, expect, it } from 'vitest';
import pkg from '../package.json';
import { GAME_VERSION, TANK } from '../src/config';

describe('config (#4)', () => {
  it('메뉴 버전은 package.json 버전과 같다', () => {
    expect(GAME_VERSION).toBe(pkg.version);
  });

  it('물 부족 경고 재무장 기준은 경고 기준보다 위에 있다', () => {
    expect(TANK.lowRearm).toBeGreaterThan(TANK.lowThreshold);
    expect(TANK.lowRearm).toBeLessThan(TANK.capacity);
  });
});
