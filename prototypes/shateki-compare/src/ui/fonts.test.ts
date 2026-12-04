import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// フォントは使う文字だけを残している（issue #71）。scripts/build-fonts.py と同じ決まりで、
// src と index.html に出てくる文字がフォントに入っているかを確かめる
const root = fileURLToPath(new URL('../..', import.meta.url));
const fonts = join(root, 'src/data/fonts');
const readChars = (dir: string) => new Set([...readFileSync(join(fonts, dir, 'chars.txt'), 'utf-8').trim()]);

const SOURCE = /\.(ts|tsx|json|css|html)$/;
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return SOURCE.test(entry.name) && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

// 絵文字はシステムの絵文字のフォントで出すので、フォントに入っていなくてよい
const isIgnorable = (c: string) => /[\s\p{Extended_Pictographic}️]/u.test(c);

describe('フォントに入っている文字（#71）', () => {
  it('算数の記号だけを、けいなんポップから取り出している', () => {
    expect([...readChars('keinann-pop-symbols')].sort()).toEqual([...'+=×÷−'].sort());
  });

  it('画面に出しうる文字は、和風ぽっぷか記号のフォントに全部入っている', () => {
    const covered = new Set([...readChars('wafu-pop'), ...readChars('keinann-pop-symbols')]);
    const files = [join(root, 'index.html'), ...sourceFiles(join(root, 'src'))];
    const missing = new Set<string>();
    for (const file of files) {
      for (const c of readFileSync(file, 'utf-8')) {
        if (!covered.has(c) && !isIgnorable(c)) missing.add(c);
      }
    }
    // 落ちたら: python3 scripts/build-fonts.py でフォントを作り直す（src/data/fonts/WEB-FONT.md）
    expect([...missing].join('')).toBe('');
  });
});
