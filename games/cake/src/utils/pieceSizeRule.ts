import type { Fraction, Order } from '../types/game'
import { areFractionsEqual } from './fraction'
export function matchesPieceSizeRule(order: Order, fractions: Fraction[]): boolean {
  if (!order.pieceSizeRule) return true
  if (fractions.length !== order.perfectPieceCount || fractions.some(f => f.numerator <= 0 || f.denominator <= 0)) return false
  if (order.pieceSizeRule === 'equal') return fractions.every(f => areFractionsEqual(f, fractions[0]))
  if (order.pieceSizeRule === 'different') return fractions.every((f, i) => fractions.slice(i + 1).every(g => !areFractionsEqual(f, g)))
  if (order.pieceSizeRule === 'pair-double') {
    if (fractions.length !== 3) return false
    return fractions.some((large, i) => {
      const small = fractions.filter((_, j) => i !== j)
      return areFractionsEqual(small[0], small[1]) && areFractionsEqual(large, { ...small[0], numerator: small[0].numerator * 2 })
    })
  }
  if (fractions.length !== 2) return false
  const [a, b] = fractions
  if (order.pieceSizeRule === 'difference-twelfth') return areFractionsEqual({ numerator: Math.abs(a.numerator * b.denominator - b.numerator * a.denominator), denominator: a.denominator * b.denominator }, { numerator: 1, denominator: 12 })
  const factor = order.pieceSizeRule === 'triple' ? 3 : 2
  return areFractionsEqual({ ...a, numerator: a.numerator * factor }, b) || areFractionsEqual(a, { ...b, numerator: b.numerator * factor })
}
export function pieceSizeInstruction(order: Order): string {
  if (order.pieceSizeRule === 'triple') return '2つに分けて、大きいほうを小さいほうの3倍にしてね。'
  if (order.pieceSizeRule === 'difference-twelfth') return '2つに分けて、大きさの差を1/12個分にしてね。'
  if (order.pieceSizeRule === 'pair-double') return '3つに分けて、2つは同じ大きさ、残りの1つはその2倍にしてね。' 
  if (order.pieceSizeRule === 'different') return '3つに分けて、すべて違う大きさにしてね。'
  if (order.pieceSizeRule === 'double') return '2つに分けて、大きいほうを小さいほうの2倍にしてね。'
  return '3つに分けて、すべて同じ大きさにしてね。'
}
export function pieceSizeHint(order: Order): string {
  if (order.pieceSizeRule === 'triple') return '注文の量を4等分して、その1つ分と3つ分の大きさに分けよう。'
  if (order.pieceSizeRule === 'difference-twelfth') return '12等分の目盛りで考えよう。大きいほうが小さいほうより1目盛り多くなるように分けてね。'
  if (order.pieceSizeRule === 'pair-double') return '注文の量を4等分して、その1つ分、1つ分、2つ分の大きさに分けよう。' 
  if (order.pieceSizeRule === 'different') return '12等分の目盛りで考えよう。同じ大きさのピースがないか確認してね。'
  if (order.pieceSizeRule === 'double') return '注文の量を3等分して、その1つ分と2つ分の大きさに分けよう。'
  return '注文の量を3等分しよう。3つのピースの分数が同じになればいいよ。'
}
