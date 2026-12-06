import type { Order, ToppingKind } from '../types/game'
const names: Record<ToppingKind, string> = { strawberry: 'いちご', banana: 'バナナ', cream: 'クリーム' }
export function toppingInstruction(order: Order): string {
  const request = order.toppingRequest
  if (!request) return ''
  const count = request.total !== undefined
    ? `種類は自由で、トッピングが全部で${request.total}つだけ入るように分けてね。`
    : `${(Object.keys(names) as ToppingKind[]).filter(k => (request.counts?.[k] ?? 0) > 0).map(k => `${names[k]}が${request.counts![k]}つ`).join('と')}だけ入るように分けてね。ほかのトッピングは入れないでね。`
  return count + (request.requireIntact === false ? '' : 'トッピングは切らないでね。')
}
