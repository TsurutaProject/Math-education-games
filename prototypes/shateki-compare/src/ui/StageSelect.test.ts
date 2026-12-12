import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './settings';
import { mapGuideAllowsShot, shooterLabel } from './StageSelect';

// マップは SVG でルビが振れないので、漢字を使わない名前（#71）
describe('マップの問題の下に出す射撃タイプの名前', () => {
  it('ふだんの画面：A はタップ。ほかは今の設定の射撃タイプ（表の射撃タイプは使わない）', () => {
    expect(shooterLabel({ variant: 'A', shooter: null }, { ...DEFAULT_SETTINGS, shooter: 'sling' }, false)).toBe('タップ');
    expect(shooterLabel({ variant: 'B', shooter: 'gun' }, { ...DEFAULT_SETTINGS, shooter: 'ring' }, false)).toBe('わなげ');
    expect(shooterLabel({ variant: 'C', shooter: 'ring' }, { ...DEFAULT_SETTINGS, shooter: 'sling' }, false)).toBe('パチンコ');
  });

  it('ふだんの画面：D・E で輪投げが選ばれていたら、遊ぶときと同じくコルク銃', () => {
    expect(shooterLabel({ variant: 'D', shooter: 'sling' }, { ...DEFAULT_SETTINGS, shooter: 'ring' }, false)).toBe('コルク');
    expect(shooterLabel({ variant: 'E', shooter: 'sling' }, { ...DEFAULT_SETTINGS, shooter: 'ring' }, false)).toBe('コルク');
  });

  it('展示モード（#46）：設定にかかわらず、表で問題ごとに決めた射撃タイプ。A はタップ', () => {
    const s = { ...DEFAULT_SETTINGS, shooter: 'gun' as const };
    expect(shooterLabel({ variant: 'A', shooter: null }, s, true)).toBe('タップ');
    expect(shooterLabel({ variant: 'C', shooter: 'ring' }, s, true)).toBe('わなげ');
    expect(shooterLabel({ variant: 'D', shooter: 'sling' }, s, true)).toBe('パチンコ');
  });
});

describe('マップ手引きの発射範囲', () => {
  const guide = { stage: 1, index: 0 };
  it('1-1の明るい円内だけを許可する（影との境界を含む）', () => {
    expect(mapGuideAllowsShot({ x: 170, y: 110 }, 1, guide)).toBe(true);
    expect(mapGuideAllowsShot({ x: 230, y: 110 }, 1, guide)).toBe(true);
    expect(mapGuideAllowsShot({ x: 231, y: 110 }, 1, guide)).toBe(false);
    expect(mapGuideAllowsShot({ x: 225, y: 165 }, 1, guide)).toBe(false);
  });
  it('拡大されたSVGでも明るい余白の画面pxを一致させる', () => {
    expect(mapGuideAllowsShot({ x: 224, y: 110 }, 1, guide, 6)).toBe(true);
    expect(mapGuideAllowsShot({ x: 225, y: 110 }, 1, guide, 6)).toBe(false);
  });
  it('別の的や別のステージを許可しない', () => {
    expect(mapGuideAllowsShot({ x: 500, y: 110 }, 1, guide)).toBe(false);
    expect(mapGuideAllowsShot({ x: 170, y: 110 }, 2, guide)).toBe(false);
  });
  it('手引き終了後は通常の外れの発射を妨げない', () => {
    expect(mapGuideAllowsShot({ x: 0, y: 0 }, 1, null)).toBe(true);
  });
});
