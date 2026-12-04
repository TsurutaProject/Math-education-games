import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, exhibitFromUrl, isStaffKey, playSettings, refFromUrl, shooterFromParam, shooterOf, upgradeSaved } from './settings';

/** localStorage の代わり（テスト用） */
function memoryStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe('exhibitFromUrl（展示モード）', () => {
  it('?mode=exhibit のときは展示モード', () => {
    expect(exhibitFromUrl('?mode=exhibit', memoryStore())).toBe(true);
    expect(exhibitFromUrl('?variant=B&mode=exhibit&shooter=gun', memoryStore())).toBe(true);
  });

  it('一度も展示モードで開いていなければ、付いていない・ほかの値のときは展示モードにしない', () => {
    const store = memoryStore();
    expect(exhibitFromUrl('', store)).toBe(false);
    expect(exhibitFromUrl('?variant=B', store)).toBe(false);
    expect(exhibitFromUrl('?mode=dev', store)).toBe(false);
  });

  it('展示モードで開いたら覚えて、ホームから入り直した（mode なし）ときも展示モード（#49）', () => {
    const store = memoryStore();
    exhibitFromUrl('?mode=exhibit', store);
    expect(exhibitFromUrl('', store)).toBe(true);
    expect(exhibitFromUrl('?node=2-3', store)).toBe(true);
  });

  it('?mode=normal で開くと、覚えた展示モードを消す', () => {
    const store = memoryStore();
    exhibitFromUrl('?mode=exhibit', store);
    expect(exhibitFromUrl('?mode=normal', store)).toBe(false);
    expect(exhibitFromUrl('', store)).toBe(false);
  });

  it('保存できない環境では、URL だけで決める', () => {
    expect(exhibitFromUrl('?mode=exhibit', null)).toBe(true);
    expect(exhibitFromUrl('', null)).toBe(false);
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } };
    expect(exhibitFromUrl('?mode=exhibit', broken)).toBe(true);
    expect(exhibitFromUrl('', broken)).toBe(false);
  });
});

describe('isStaffKey（スタッフ用パネルを開くキー）', () => {
  const key = (over: Partial<Parameters<typeof isStaffKey>[0]> = {}) => ({
    ctrlKey: true,
    shiftKey: true,
    altKey: false,
    metaKey: false,
    code: 'KeyS',
    ...over,
  });

  it('Ctrl + Shift + S で開く', () => {
    expect(isStaffKey(key())).toBe(true);
  });

  it('ほかのキーや、足りない・多い組み合わせでは開かない', () => {
    expect(isStaffKey(key({ code: 'KeyA' }))).toBe(false);
    expect(isStaffKey(key({ shiftKey: false }))).toBe(false);
    expect(isStaffKey(key({ ctrlKey: false }))).toBe(false);
    expect(isStaffKey(key({ altKey: true }))).toBe(false);
    expect(isStaffKey(key({ metaKey: true }))).toBe(false);
  });
});

describe('輪投げの名前（catapult → ring）', () => {
  it('URL の射撃タイプは、前の名前の catapult も ring として読む', () => {
    expect(shooterFromParam('ring')).toBe('ring');
    expect(shooterFromParam('catapult')).toBe('ring');
    expect(shooterFromParam('gun')).toBe('gun');
    expect(shooterFromParam('bow')).toBeNull();
    expect(shooterFromParam(null)).toBeNull();
  });

  it('前の形で保存した設定を、今の名前に引き継ぐ', () => {
    expect(upgradeSaved({ shooter: 'catapult', catapultTime: 1.2, catapultShowLanding: false, sound: false })).toEqual({
      shooter: 'ring',
      ringTime: 1.2,
      ringShowLanding: false,
      sound: false,
    });
  });

  it('今の名前の値があれば、そちらを使う。知らない射撃タイプは捨てて既定に戻す', () => {
    expect(upgradeSaved({ catapultTime: 1.2, ringTime: 0.5 })).toEqual({ ringTime: 0.5 });
    expect(upgradeSaved({ shooter: 'bow' })).toEqual({});
  });

  it('D の札の看板は、既定で出す。前に保存した設定（laneBoard がない）も既定のまま（#62）', () => {
    expect(DEFAULT_SETTINGS.laneBoard).toBe(true);
    expect({ ...DEFAULT_SETTINGS, ...upgradeSaved({ laneAssist: false }) }.laneBoard).toBe(true);
  });
});

describe('refFromUrl（URL で問題を指定する）', () => {
  it('?node=2-3 はステージ 2 の 3 問目', () => {
    expect(refFromUrl('?node=2-3&shooter=gun')).toEqual({ stage: 2, index: 2 });
  });

  it('前の形の ?variant= は、その遊び方がコースで最初に出てくる問題', () => {
    expect(refFromUrl('?variant=b')).toEqual({ stage: 1, index: 0 });
    expect(refFromUrl('?variant=E&mode=exhibit')).toEqual({ stage: 1, index: 5 });
  });

  it('?node= が先。コースにない番号・指定なしは null', () => {
    expect(refFromUrl('?node=1-2&variant=E')).toEqual({ stage: 1, index: 1 });
    expect(refFromUrl('?node=9-9')).toBeNull();
    expect(refFromUrl('')).toBeNull();
  });
});

describe('playSettings（展示モードで射撃タイプを問題ごとに固定する #46）', () => {
  const s = { ...DEFAULT_SETTINGS, shooter: 'ring' as const };

  it('展示モードでは、表で決めた射撃タイプにする（設定・URL の射撃タイプは使わない）', () => {
    expect(playSettings({ shooter: 'sling' }, s, true).shooter).toBe('sling');
    expect(shooterOf('D', playSettings({ shooter: 'gun' }, s, true))).toBe('gun');
  });

  it('展示モードの A は表の射撃タイプがないので、タップのまま', () => {
    expect(shooterOf('A', playSettings({ shooter: null }, s, true))).toBe('tap');
  });

  it('ふだんの画面では設定のまま（同じオブジェクトを返す）', () => {
    expect(playSettings({ shooter: 'sling' }, s, false)).toBe(s);
  });

  it('射撃タイプのほかの設定は変えない', () => {
    const custom = { ...s, slingSpeed: 1234 };
    expect(playSettings({ shooter: 'gun' }, custom, true)).toEqual({ ...custom, shooter: 'gun' });
  });

  it('はじめの手引きは、既定で出す。前に保存した設定（tutorial がない）も既定のまま（#15）', () => {
    expect(DEFAULT_SETTINGS.tutorial).toBe(true);
    expect({ ...DEFAULT_SETTINGS, ...upgradeSaved({ laneAssist: false }) }.tutorial).toBe(true);
  });
});

// タップから変更した導入問題は、保存した射撃タイプで置き換えない。
describe('導入問題のコルク銃', () => {
  it('通常・展示どちらも、パチンコや輪投げの設定より導入の銃を優先する', () => {
    for (const exhibit of [false, true]) {
      for (const shooter of ['sling', 'ring'] as const) {
        expect(playSettings({ role: 'intro', shooter: 'gun' }, { ...DEFAULT_SETTINGS, shooter }, exhibit).shooter).toBe('gun');
      }
    }
  });
});
