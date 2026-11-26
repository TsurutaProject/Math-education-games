import type { Order, CakePieceModel, CakeKind } from '../types/game'
import { getCakeById } from '../data/cakes'
import { addFractions, compareFractions, formatFraction } from './fraction'
export function getCakeFeedback(order: Order, pieces: CakePieceModel[], fallback: CakeKind) {
  const items = order.items ?? [{ cakeKind: order.cakeKind, target: order.target }]
  const unexpected = [...new Set(pieces.map(p => p.cakeKind ?? fallback))].filter(kind => !items.some(i => i.cakeKind === kind))
  if (unexpected.length) return {
    title: 'ケーキの種類が違うよ',
    detail: `注文は${items.map(i => getCakeById(i.cakeKind).name).join('と')}だよ。${unexpected.map(k => getCakeById(k).name).join('と')}をまな板に戻してね。`,
  }
  const details = items.flatMap(item => {
    const amount = addFractions(pieces.filter(p => (p.cakeKind ?? fallback) === item.cakeKind).map(p => p.fraction))
    const comparison = compareFractions(amount, item.target)
    if (!comparison) return []
    return [`${getCakeById(item.cakeKind).name}が${comparison < 0 ? '足りない' : '多い'}よ。今は${formatFraction(amount)}個分、注文は${formatFraction(item.target)}個分だよ。`]
  })
  return { title: 'ケーキの量を確認してね', detail: details.join(' ') }
}
