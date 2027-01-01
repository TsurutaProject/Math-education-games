import { CutVisual, ComboVisual } from './TutorialVisual'
import { getResearch } from '../research/recorder'
import { cakeImages, feedbackImages, toolImages } from '../data/assets'
import { FuriganaText } from './FuriganaText'

export type HelpView = 'guide' | 'tutorial'

interface HelpMenuProps {
  openView: HelpView | null
  setOpenView: (view: HelpView | null) => void
  onPractice?: () => void
  onOpenTutorial: () => void
}

function HalfCakeVisual() {
  return <figure className="guide-half-cake"><img src={cakeImages.shortcake} alt="半分のケーキ" /><figcaption>1/2</figcaption></figure>
}

export function HelpMenu({ openView, setOpenView, onOpenTutorial, onPractice }: HelpMenuProps) {
  return (
    <>
      <section className="help-menu" aria-label="ヘルプ">
        <button type="button" onClick={() => { getResearch().action('help_open', { view: 'guide' }); setOpenView('guide') }}>
          <FuriganaText text="操作ガイド" />
        </button>
        <button type="button" onClick={() => { getResearch().action('help_open', { view: 'tutorial' }); setOpenView('tutorial') }}>
          チュートリアル
        </button>
      </section>

      {openView !== null ? (
        <div className="help-overlay" role="dialog" aria-modal="true" aria-labelledby="help-title">
          <section className={`help-dialog${openView === 'guide' ? ' help-dialog--guide' : ''}`}>
            <button
              type="button"
              className="help-dialog__close"
              aria-label="閉じる"
              onClick={() => { getResearch().action('help_close', { view: openView }); setOpenView(null) }}
            >
              ×
            </button>
            <h2 id="help-title">
              <FuriganaText text={openView === 'guide' ? '操作ガイド' : 'チュートリアル'} />
            </h2>

            {openView === 'guide' ? (
              <div className="help-guide">
                <article className="help-guide__step">
                  <CutVisual />
                  <strong>1. <FuriganaText text="切る" /></strong>
                  <p><FuriganaText text="点線をなぞろう。" /></p>
                </article>
                <article className="help-guide__step">
                  <div className="help-guide__visual help-guide__visual--move" aria-hidden="true">
                    <img src={toolImages.move} alt="" />
                    <HalfCakeVisual />
                    <b>→</b>
                    <div>トレイ</div>
                  </div>
                  <strong>2. <FuriganaText text="運ぶ" /></strong>
                  <p><span className="guide-phrase"><FuriganaText text="トングに切りかえて、" /></span><br /><span className="guide-phrase"><FuriganaText text="ピースをトレーへ移す。" /></span></p>
                </article>
                <article className="help-guide__step">
                  <div className="help-guide__visual help-guide__visual--serve" aria-hidden="true">
                    <img src={feedbackImages.happy} alt="" />
                    <div><HalfCakeVisual /><b><FuriganaText text="わたす" /></b></div>
                  </div>
                  <strong>3. <FuriganaText text="わたす" /></strong>
                  <p><span className="guide-phrase"><FuriganaText text="合計をたしかめて、" /></span><br /><span className="guide-phrase"><FuriganaText text="お客さんにわたす。" /></span></p>
                </article>
              </div>
            ) : (
              <div className="help-dialog__hints">
                {onPractice && <button type="button" className="button button--primary" onClick={onPractice}>
                  <FuriganaText text="このステージの練習" />
                </button>}
                <button type="button" className="button button--primary" onClick={() => { setOpenView(null); onOpenTutorial() }}>
                  <FuriganaText text={onPractice ? "きほんの練習" : "実際に操作して練習する"} />
                </button>
                <article className="hint-card">
                  <strong><FuriganaText text="ケーキの切り方" /></strong>
                  <div className="tutorial-cut-examples"><CutVisual /><CutVisual smallPiece /></div>
                </article>
                <article className="hint-card">
                  <strong><FuriganaText text="組み合わせてもOK" /></strong>
                  <p>たとえば…</p>
                  <p><FuriganaText text="1/2 は 1/4 + 1/4 でも作れます。" /></p>
                  <p><FuriganaText text="3/4 は 1/2 + 1/4 でも作れます。" /></p>
                </article>
                <article className="hint-card">
                  <strong><FuriganaText text="ボーナス" /></strong>
                  <p><FuriganaText text="トッピングを切らずにわたすと、売上に120円プラス！" /></p>
                </article>
              </div>
            )}
            {openView === 'tutorial' && <ComboVisual />}
          </section>
        </div>
      ) : null}
    </>
  )
}
