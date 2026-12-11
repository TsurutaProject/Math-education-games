import { describe, expect, it } from 'vitest';
import { designUrl, fitScale, outerUrl } from './viewport';

describe('fitScale（1280×800 を画面に収める倍率）', () => {
  it('同じ大きさなら 1 倍', () => {
    expect(fitScale(1280, 800)).toBe(1);
  });

  it('幅と高さのうち、はみ出さないほうに合わせる', () => {
    expect(fitScale(1024, 768)).toBeCloseTo(0.8); // 4:3 のタブレット：幅に合わせ、上下に帯
    expect(fitScale(1920, 1080)).toBeCloseTo(1.35); // 16:9：高さに合わせ、左右に帯
    expect(fitScale(1366, 768)).toBeCloseTo(0.96);
  });
});

describe('designUrl・outerUrl（iframe の中と外の URL）', () => {
  const page = 'http://localhost:5179/?node=2-3&shooter=sling';

  it('中の URL には印を付け、ほかの値はそのまま', () => {
    const inner = new URL(designUrl(page));
    expect(inner.searchParams.get('gameViewport')).toBe('design');
    expect(inner.searchParams.get('node')).toBe('2-3');
    expect(inner.searchParams.get('shooter')).toBe('sling');
  });

  it('外の URL に戻すと印だけが消える', () => {
    expect(outerUrl(designUrl(page))).toBe(page);
    expect(outerUrl('http://localhost:5179/?mode=exhibit&gameViewport=design&node=1-1')).toBe('http://localhost:5179/?mode=exhibit&node=1-1');
  });
});
