import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// 画面の漢字には全部ルビを振る（#71）。src/ui の画面（.tsx）に、ルビの外の漢字が残っていないかを確かめる。
// 対象外：設定パネル（開発用・スタッフ用）、コメント、読み上げ用の aria-label、マウスを乗せると出る title、
// ブラウザの確認ダイアログ（window.confirm。ルビが付けられない）。.ts の定数の言葉はここでは見ないので、画面に出す言葉は .tsx に書く
const ui = fileURLToPath(new URL('.', import.meta.url));
const SKIP = new Set(['SettingsPanel.tsx']);
const KANJI = /[一-鿿々]/;

/** 漢字の残りを探す前に、対象外のところを消す */
function stripAllowed(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
    .replace(/<ruby>[\s\S]*?<\/ruby>/g, '')
    // aria-label="…" / title="…" / aria-label={…}（中の ${…} は1段まで）
    .replace(/\b(aria-label|title)=("[^"]*"|\{(?:[^{}]|\{[^{}]*\})*\})/g, '')
    .replace(/window\.confirm\([^)]*\)/g, '');
}

describe('画面の漢字のルビ（#71）', () => {
  it('src/ui の画面の言葉で、ルビの外に漢字がない', () => {
    const found: string[] = [];
    const files = readdirSync(ui).filter((name) => name.endsWith('.tsx') && !SKIP.has(name));
    expect(files.length).toBeGreaterThan(10);
    for (const name of files) {
      stripAllowed(readFileSync(join(ui, name), 'utf-8')).split('\n').forEach((line, i) => {
        if (KANJI.test(line)) found.push(`${name}:${i + 1} ${line.trim()}`);
      });
    }
    // 落ちたら、その漢字に <ruby>漢字<rt>よみ</rt></ruby> を振る（SVG の <text> では振れないので、ひらがなにする）
    expect(found).toEqual([]);
  });

  it('対象外のところは消し、ルビの外の漢字は見つける', () => {
    expect(stripAllowed('<p><ruby>問題<rt>もんだい</rt></ruby>へ</p>')).not.toMatch(KANJI);
    expect(stripAllowed('<g aria-label={`のこり ${n} 発`} title="設定">')).not.toMatch(KANJI);
    expect(stripAllowed('// 問題\n/* 問題 */')).not.toMatch(KANJI);
    expect(stripAllowed('<p>つぎの問題へ</p>')).toMatch(KANJI);
  });
});
