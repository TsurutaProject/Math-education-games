import { toolImages } from '../data/assets'
import { FuriganaText } from './FuriganaText'

export function CutVisual({ smallPiece = false }: { smallPiece?: boolean }) {
  const end = smallPiece ? 80 : 140
  return (
    <figure className={smallPiece ? "tutorial-cut tutorial-cut--quarter" : "tutorial-cut"}>
      <svg viewBox="0 0 240 160" role="img" aria-label={smallPiece ? '外側から中心まで2かい切る見本' : '上から下まで切って半分にする見本'}>
        <circle cx="120" cy="80" r="60" fill="#fffaf2" stroke="#b17b45" strokeWidth="3" />
        {smallPiece && <><path d="M180 80H120" className="tutorial-cut__second-trace" pathLength="1" stroke="#ef7951" strokeWidth="5" /><g transform="rotate(90 120 80)"><g className="tutorial-cut__second-knife"><image href={toolImages.cut} x="113" y="0" width="42" height="42" /></g></g></>}
        <path d={`M120 20V${end}`} stroke="#99795f" strokeWidth="3" strokeDasharray="5 5" />
        <path className="tutorial-cut__trace" d={`M120 20V${end}`} pathLength="1" stroke="#ef7951" strokeWidth="5" fill="none" />
        <circle cx="120" cy={end} r="5" fill="#ef7951" />
        <g className={`tutorial-cut__knife${smallPiece ? ' tutorial-cut__knife--short' : ''}`}>
          <image href={toolImages.cut} x="113" y="0" width="42" height="42" />
        </g>
        <path d={`M94 24V${end - 6}m-5-7 5 7 5-7`} fill="none" stroke="#a45a25" strokeWidth="3" />
        {smallPiece && <path d="M176 103H126m7-5 -7 5 7 5" fill="none" stroke="#a45a25" strokeWidth="3" />}
      </svg>
      <figcaption><FuriganaText text={smallPiece ? '1/4：外側 → 中心を2かい' : '半分：上 → 下まで'} /></figcaption>
    </figure>
  )
}

export function ComboVisual() {
  return (
    <div className="tutorial-combo">
      <div className="tutorial-combo__steps" aria-label="コンボのボーナス">
        {[0, 50, 100].map((bonus, i) => (
          <div key={bonus}><b>{i + 1} COMBO</b><strong>+{bonus}<FuriganaText text="円" /></strong></div>
        ))}
        <span>…</span>
      </div>
      <p><FuriganaText text="つづけて成功 → ボーナスUP！" /></p>
      <div className="tutorial-combo__rules">
        <span><FuriganaText text="まちがい → 0コンボ" /></span>
        <span><FuriganaText text="ステージ移動 → つづく" /></span>
      </div>
    </div>
  )
}
