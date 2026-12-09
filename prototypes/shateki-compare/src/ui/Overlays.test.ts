import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { OutOverlay, ZukanScreen } from './Overlays';

// ルビ（#71）の読みとタグを除いた、画面に見える言葉で確かめる
const visible = (html: string) => html.replace(/<rt>.*?<\/rt>/g, '').replace(/<\/?ruby>/g, '');

describe('失敗画面の次の問題への移動', () => {
  it('移動を許可しない場合は再挑戦だけ表示する', () => {
    const html = visible(renderToStaticMarkup(createElement(OutOverlay, { goal: 40, steps: [], onRetry: () => {} })));
    expect(html).toContain('もういちど');
    expect(html).not.toContain('つぎの問題へ');
  });
  it('通常の失敗画面では次の問題へ進める', () => {
    const html = visible(renderToStaticMarkup(createElement(OutOverlay, { goal: 40, steps: [], onRetry: () => {}, onNext: () => {} })));
    expect(html).toContain('つぎの問題へ');
  });
});

describe('チュートリアルの別解への誘導', () => {
  const entries = [{ key: 'first', expression: '20 + 10 + 10' }];
  it('1つ目の解き方では別解を強調し、次へ進むボタンを出さない', () => {
    const html = visible(renderToStaticMarkup(createElement(ZukanScreen, { goal: 40, total: 2, entries, latestKey: 'first', latestIsNew: true, guideAnother: true, onAnother: () => {} })));
    expect(html).toContain('tutorial-another tutorial-pulse');
    expect(html).toContain('ほかの解き方を見つける');
    expect(html).not.toContain('つぎの問題へ');
  });
  it('2つ見つけた後は次の問題へ進める', () => {
    const html = visible(renderToStaticMarkup(createElement(ZukanScreen, { goal: 40, total: 2, entries: [...entries, { key: 'second', expression: '20 + 15 + 5' }], latestKey: 'second', latestIsNew: true, guideNext: true, onAnother: () => {}, onNext: () => {} })));
    expect(html).toContain('つぎの問題へ');
  });
  it('次へ進む案内中は別解への再挑戦を無効にする', () => {
    for (const total of [2, 3]) {
      const html = visible(renderToStaticMarkup(createElement(ZukanScreen, { goal: 40, total, entries: [...entries, { key: 'second', expression: '20 + 15 + 5' }], latestKey: 'second', latestIsNew: true, guideNext: true, onAnother: () => {}, onNext: () => {} })));
      const buttons = html.match(/<button[^>]*>[\s\S]*?<\/button>/g) ?? [];
      expect(buttons.find(button => /ほかの解き方|もういちど/.test(button))).toContain('disabled=""');
      expect(buttons.find(button => button.includes('つぎの問題へ'))).not.toContain('disabled');
    }
  });
});
