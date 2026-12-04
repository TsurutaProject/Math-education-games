# 射的のフォント（issue #71）

画面の文字は **和風ぽっぷ**、算数の記号（`+ = × ÷ −`）だけ **けいなんポップ**（ケーキのゲームと同じフォント）で出す。
和風ぽっぷの `×` は丸に斜め線の形（Ø のよう）、半角の `=` は小さくて `:` に見えるため。読み込みは `src/styles.css` の `@font-face`。

| フォルダ | 中身 |
| --- | --- |
| `wafu-pop/` | 元のフォント `wafu-pop.ttf`（配布の zip の `和風ぽっぷ.ttf` の名前だけ変えたもの）・`Readme.txt`（そのまま）・画面で使う `wafu-pop-web.woff2`・入っている文字の一覧 `chars.txt` |
| `keinann-pop-symbols/` | 画面で使う `keinann-pop-symbols.woff2`・`chars.txt`・`Readme.pdf`（`games/cake` のものを写した）。元のフォントは `games/cake/src/data/cake-assets/keinann-pop/keinann-pop.ttf` を使う |

## 作り方

元のフォントは 16.7MB あるので、使う文字だけを残して woff2 にしている（約 4MB）。

```sh
python3 -m pip install fonttools brotli
python3 scripts/build-fonts.py
```

- 和風ぽっぷに残す文字：ASCII・かな・全角英数・JIS 第1水準の記号と漢字と、`src` と `index.html` に出てくる文字。算数の記号は入れない（けいなんポップが読めなかったときに、和風ぽっぷの形で出ないように）
- けいなんポップに残す文字：`+ = × ÷ −` の5文字だけ。`styles.css` の `unicode-range` も同じ5文字
- 第1水準にない漢字や記号を画面に足すと、`src/ui/fonts.test.ts` が落ちる。そのときは上のスクリプトでフォントを作り直す。ひらがな・カタカナ・第1水準の漢字だけなら作り直しはいらない

## Safari

元のフォントはどちらも、横書きでも縦書きの字形（縦向きの「ー」や括弧）を出す設定（AAT の `morx` テーブル）を持っている。ケーキはこの設定を書き換えた ttf を使っている（`games/cake/src/data/cake-assets/keinann-pop/WEB-FONT.md`）。
射的では、文字を残す道具（fontTools の subset）が `morx` を捨てるので、別の修正はいらない。スクリプトは `morx` が残っていないことを確かめる。

## ライセンス

どちらも作者はやっちゃん（https://yattyann.booth.pm/）、SIL Open Font License 1.1。
文字を減らしたものも OFL のまま。フォントの中の名前の表と Readme に、名前を変えなければいけない決まり（Reserved Font Name）は書かれていなかった。クレジットは `public/CREDITS.md`。
