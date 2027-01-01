import { Fragment } from 'react'
import { toppingInstruction } from '../data/toppingText'
import { pieceSizeInstruction, pieceSizeHint } from '../utils/pieceSizeRule'
import { getCakeById } from '../data/cakes'
import type { CakeDefinition, Fraction, Order } from '../types/game'
import { formatFraction, gcd } from '../utils/fraction'
import { FuriganaText } from './FuriganaText'

interface OrderBubbleProps {
  order: Order
  onHintToggle: (open: boolean) => void
  emphasizeCakeKind: boolean
  cake: CakeDefinition
}

const getPiecePlan = (order: Order): Fraction[] => {
  if (order.recipePieces !== undefined) {
    return order.recipePieces
  }

  return [order.target]
}

export function OrderBubble({ order, cake, onHintToggle, emphasizeCakeKind }: OrderBubbleProps) {
  const requestItems = order.items?.toSorted((first, second) =>
    Number(first.cakeKind === 'chocolate') - Number(second.cakeKind === 'chocolate'),
  ) ?? [{ cakeKind: cake.id, target: order.target }]
  const bonusRequest = order.pieceSizeRule ? pieceSizeInstruction(order) : order.toppingRequest ? toppingInstruction(order) : order.perfectPieceCount !== undefined
    ? `${order.perfectPieceCount}ピースで作ると最高評価です。`
    : order.recipePieces !== undefined
      ? `${order.recipePieces.map(formatFraction).join('と')}の組み合わせだと、もっと嬉しいです。`
      : ''
  const piecePlan = getPiecePlan(order)
  const isPieceCountChallenge = order.perfectPieceCount !== undefined
  const denominator = piecePlan.reduce((common, piece) =>
    common * piece.denominator / gcd(common, piece.denominator), 1)
  const numerators = piecePlan.map((piece) => piece.numerator * (denominator / piece.denominator))
  const hint = order.pieceSizeRule ? pieceSizeHint(order) : order.items
    ? 'ケーキを切り替えて、同じトレーにのせよう。ケーキごとの量を確認してね。'
    : order.toppingRequest ? toppingInstruction(order)
    : isPieceCountChallenge
    ? `合計を${formatFraction(order.target)}にそろえよう。大きいピースをさらに切ると、量を変えずにピースの数を増やせるよ。最高評価は${order.perfectPieceCount}ピースです。`
    : piecePlan.length > 1
      ? `ケーキを${denominator}等分した大きさで考えよう。${piecePlan.map((piece, index) => `${formatFraction(piece)}は${numerators[index]}個分`).join('、')}。合わせると${numerators.join('＋')}＝${numerators.reduce((sum, n) => sum + n, 0)}個分で、${formatFraction(order.target)}になるよ。`
      : `トレーのケーキの合計を${formatFraction(order.target)}個分にしよう。1つのピースでも、いくつかのピースを合わせてもいいよ。`

  return (
    <section className="order-bubble" aria-label="注文">
      <div className="order-bubble__body">
        <p className="order-bubble__message">
          <span className="asset-label order-label"><span className="badge-text badge-ruby" aria-label="注文">注文<span className="badge-reading" aria-hidden="true">ちゅうもん</span></span></span>
          <strong className="order-bubble__message-text">
            {requestItems.map((item, index) => (
              <span className="order-request-item" key={item.cakeKind}>
                <span className={`order-request-name${emphasizeCakeKind ? ' order-request-key' : ''}`}><FuriganaText text={getCakeById(item.cakeKind).name} /></span>
                <span className="order-request-connector">を</span>
                <span className="order-request-key"><FuriganaText text={`${item.target.denominator === 1 ? item.target.numerator : `${item.target.denominator}分の${item.target.numerator}`}個分`} /></span>
                <span className="order-request-connector">{index === requestItems.length - 1 ? 'ください。' : '、'}</span>
              </span>
            ))}
            {bonusRequest !== '' && <span className="order-bonus-request">{order.toppingRequest?.requireIntact === false
              ? bonusRequest.split(/(?<=。)/).map((sentence, index) => (
                <Fragment key={sentence}>
                  {index > 0 && <br />}
                  <FuriganaText text={sentence} />
                </Fragment>
              ))
              : <FuriganaText text={bonusRequest} />}</span>}
          </strong>
        </p>
        <details key={order.id} className="order-bubble__plan" onToggle={event => { onHintToggle(event.currentTarget.open) }}><summary><FuriganaText text="ヒント・最高評価の条件" /></summary>
          <p className="order-hint-explanation"><FuriganaText text={hint} /></p>
          <span className="order-bubble__label">
            <FuriganaText text={isPieceCountChallenge ? '最高評価' : order.recipePieces !== undefined ? '作るピース' : '必要な量'} />
          </span>
          <div
            className="order-bubble__pieces"
            aria-label={
              isPieceCountChallenge
                ? `最高評価は${order.perfectPieceCount}ピース`
                : order.recipePieces !== undefined
                  ? `作るピースは ${piecePlan.map(formatFraction).join(' と ')}`
                  : `必要な量は${formatFraction(order.target)}個分`
            }
          >
            {order.items ? requestItems.map(item => <span key={item.cakeKind} className="order-piece-chip"><FuriganaText text={`${getCakeById(item.cakeKind).name} ${formatFraction(item.target)}`} /></span>) : isPieceCountChallenge ? (
              <span className="order-piece-chip">{order.perfectPieceCount}ピース</span>
            ) : (
              piecePlan.map((fraction, index) => (
                <span key={`${formatFraction(fraction)}-${index}`} className="order-piece-chip">
                  {formatFraction(fraction)}
                </span>
              ))
            )}
          </div>
        </details>
      </div>
    </section>
  )
}
