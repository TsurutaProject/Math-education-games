"""射的で使うフォント（woff2）を元のフォントから作る。

    python3 -m pip install fonttools brotli
    python3 scripts/build-fonts.py

作るもの（どちらも src/data/fonts/ の下）:
- wafu-pop/wafu-pop-web.woff2: 和風ぽっぷから、かな・英数字・JIS 第1水準の漢字と、
  src に出てくる文字だけを残したもの。算数の記号（SYMBOLS）は入れない
- keinann-pop-symbols/keinann-pop-symbols.woff2: けいなんポップ（ケーキのフォント）から、
  SYMBOLS だけを残したもの。和風ぽっぷの × は Ø に、= は : に見えるため
- それぞれの chars.txt: フォントに入った文字の一覧（src/ui/fonts.test.ts が使う）

文字を残す道具（fontTools.subset）は morx テーブルを捨てる。Safari で横書きでも
縦書きの字形が出る原因（ケーキの WEB-FONT.md）はこれで消えるので、別の修正はいらない。
"""
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
FONTS = ROOT / 'src/data/fonts'
WAFU = FONTS / 'wafu-pop'
SYMBOL_DIR = FONTS / 'keinann-pop-symbols'
KEINANN = ROOT.parents[1] / 'games/cake/src/data/cake-assets/keinann-pop/keinann-pop.ttf'

# 和風ぽっぷではなく、けいなんポップで出す記号（styles.css の unicode-range と同じ）
SYMBOLS = '+=×÷−'
SOURCE_SUFFIXES = {'.ts', '.tsx', '.json', '.css', '.html'}


def jis_level1():
    """JIS X 0208 の記号・英数字・かな（1〜8 区）と第1水準の漢字（16〜47 区）。"""
    chars = set()
    for lead in range(0x81, 0x99):
        for trail in range(0x40, 0xFD):
            if lead == 0x98 and trail >= 0x9F:  # 0x989F から第2水準
                break
            try:
                chars.add(bytes([lead, trail]).decode('cp932'))
            except UnicodeDecodeError:
                pass
    return chars


def source_chars():
    """src と index.html に出てくる文字（テストのファイルは除く）。"""
    files = [ROOT / 'index.html'] + [
        p for p in (ROOT / 'src').rglob('*')
        if p.suffix in SOURCE_SUFFIXES and not p.name.endswith('.test.ts')
    ]
    return {c for p in files for c in p.read_text(encoding='utf-8')}


def build(src, dest, text):
    options = subset.Options()
    options.flavor = 'woff2'
    options.layout_features = ['*']
    options.name_IDs = ['*']
    options.notdef_outline = True
    font = subset.load_font(str(src), options)
    covered = set(chr(c) for c in font.getBestCmap())
    keep = {c for c in text if c in covered}
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=''.join(sorted(keep)))
    subsetter.subset(font)
    subset.save_font(font, str(dest), options)
    assert 'morx' not in TTFont(str(dest)), 'morx が残ると Safari で縦書きの字形が出る'
    (dest.parent / 'chars.txt').write_text(''.join(sorted(keep)) + '\n', encoding='utf-8')
    print(f'{dest.relative_to(ROOT)}: {len(keep)} 字, {dest.stat().st_size / 1e6:.2f} MB')


if __name__ == '__main__':
    base = {chr(c) for c in range(0x20, 0x7F)}
    base |= {chr(c) for c in range(0x3000, 0x3100)}  # 記号・ひらがな・カタカナ
    base |= {chr(c) for c in range(0xFF01, 0xFFA0)}  # 全角英数・半角カナ
    wafu_text = (base | jis_level1() | source_chars()) - set(SYMBOLS)
    build(WAFU / 'wafu-pop.ttf', WAFU / 'wafu-pop-web.woff2', wafu_text)
    build(KEINANN, SYMBOL_DIR / 'keinann-pop-symbols.woff2', set(SYMBOLS))
