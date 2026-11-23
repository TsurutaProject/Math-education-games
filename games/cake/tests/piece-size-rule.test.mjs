import { test } from 'node:test'
import assert from 'node:assert/strict'
import { importTs } from './import-ts.mjs'
const { orders } = await importTs(new URL('../src/data/orders.ts', import.meta.url))
const { evaluateOrder } = await importTs(new URL('../src/utils/orderEvaluation.ts', import.meta.url))
const { matchesPieceSizeRule } = await importTs(new URL('../src/utils/pieceSizeRule.ts', import.meta.url))
const f = (n,d=12) => ({numerator:n,denominator:d})
const request = rule => ({pieceSizeRule:rule,perfectPieceCount:rule==='double'?2:3})
test('サイズ条件を約分・順序によらず判定する',()=>{
 assert.equal(matchesPieceSizeRule(request('equal'),[f(1,6),f(2),f(2,12)]),true)
 assert.equal(matchesPieceSizeRule(request('different'),[f(1,6),f(2),f(3)]),false)
 assert.equal(matchesPieceSizeRule(request('different'),[f(3),f(1),f(2)]),true)
 for(const values of [[f(2),f(1)],[f(1),f(2)]]) assert.equal(matchesPieceSizeRule(request('double'),values),true)
 assert.equal(matchesPieceSizeRule(request('double'),[f(3),f(1)]),false)
 assert.equal(matchesPieceSizeRule(request('equal'),[f(1),f(1)]),false)
})
test('全10注文が12等分の切り方で解け、同量でも条件違反は不成立',()=>{
 const targets=orders.filter(o=>o.pieceSizeRule)
 assert.equal(targets.length,10)
 for(const order of targets){
  let solutions=0
  for(let a=1;a<=12;a++)for(let b=1;b<=12;b++)for(const c of order.perfectPieceCount===3?Array.from({length:12},(_,i)=>i+1):[0]){
   if((a+b+c)*order.target.denominator!==order.target.numerator*12)continue
   const pieces=[a,b,...(c?[c]:[])].map(n=>({fraction:f(n),cakeKind:order.cakeKind}))
   const result=evaluateOrder(order,pieces,order.cakeKind)
   assert.equal(result.quantityCorrect,true)
   if(result.correct)solutions++
  }
  assert.ok(solutions>0,order.id)
  // A single piece of the requested quantity is never sufficient.
  assert.equal(evaluateOrder(order,[{fraction:order.target,cakeKind:order.cakeKind}],order.cakeKind).correct,false)
 }
})

test('追加した比率・差・同じ2つと2倍の条件は順序に依存しない',()=>{
 for(const [rule,count,good,bad] of [
  ['triple',2,[2,6],[3,5]],
  ['difference-twelfth',2,[3,4],[2,5]],
  ['pair-double',3,[2,2,4],[1,3,4]],
 ]) {
  const o={pieceSizeRule:rule,perfectPieceCount:count}
  assert.equal(matchesPieceSizeRule(o,good.map(n=>f(n))),true)
  assert.equal(matchesPieceSizeRule(o,good.toReversed().map(n=>f(n))),true)
  assert.equal(matchesPieceSizeRule(o,bad.map(n=>f(n))),false)
 }
})
