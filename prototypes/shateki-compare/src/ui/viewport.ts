/**
 * 画面の大きさをそろえる（#71）。ケーキ（games/cake の GameViewport）と同じ仕組み。
 * ゲームはいつも 1280×800 の大きさの iframe の中で動かし、iframe ごと拡大・縮小して画面に合わせる。
 * 画面の大きさがちがっても、見た目の比は同じになる（あまったところは帯になる）。
 * 1280×800 は、これまで画面の確認に使ってきた大きさ。ケーキ（2048×1280）と同じ縦横の比
 */
export const DESIGN_WIDTH = 1280;
export const DESIGN_HEIGHT = 800;

/** iframe の中のページに付ける印（?gameViewport=design） */
const VIEWPORT_PARAM = 'gameViewport';
const VIEWPORT_DESIGN = 'design';

/** 画面（幅・高さ）に収まる倍率。はみ出さない大きいほう */
export function fitScale(width: number, height: number): number {
  return Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT);
}

/** 外側のページの URL から、iframe の中で開く URL を作る */
export function designUrl(href: string): string {
  const url = new URL(href);
  url.searchParams.set(VIEWPORT_PARAM, VIEWPORT_DESIGN);
  return url.href;
}

/** iframe の中の URL から、外側のページの URL に戻す（印を消す） */
export function outerUrl(href: string): string {
  const url = new URL(href);
  url.searchParams.delete(VIEWPORT_PARAM);
  return url.href;
}

/** iframe の中（1280×800 の画面）で動いているか。印だけ付けて直接開いたときは外側として扱う */
export function isDesignViewport(win: Window = window): boolean {
  return win.parent !== win && new URLSearchParams(win.location.search).get(VIEWPORT_PARAM) === VIEWPORT_DESIGN;
}

/** 同じサイトの外側のページ。iframe の中でなければ・別のサイトに埋め込まれていれば null */
export function outerWindow(win: Window = window): Window | null {
  if (win.parent === win) return null;
  try {
    return win.parent.location.origin === win.location.origin ? win.parent : null;
  } catch {
    return null; // 別のサイトの中では、外側にさわれない
  }
}
