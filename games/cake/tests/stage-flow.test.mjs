import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

// Run App's real event handlers and geometry. Presentational children are
// inspected as element records; the hook harness explicitly rerenders after actions.
let slots = [], cursor = 0
const hooks = {
  useState(initial) {
    const i = cursor++
    if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial
    return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value }]
  },
  useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial } },
  useMemo(fn) { return fn() },
  useEffect() {},
}
globalThis.__cakeTestHooks = hooks
globalThis.window = {
  history: { state: { cakeAdmin: true } },
  localStorage: { getItem() { assert.fail('admin read player data') }, setItem() { assert.fail('admin wrote player data') } },
  setTimeout() {},
}
const toUrl = text => `data:text/javascript;base64,${Buffer.from(text).toString('base64')}`
const cache = new Map()
function load(url) {
  if (cache.has(url.href)) return cache.get(url.href)
  let source = readFileSync(url, 'utf8')
  // Node has no Vite environment; use the default development configuration.
  source = source.replace(/import\.meta\.env/g, '({})')
  source = source.replace(/import ['"][^'"]+\.css['"];?/g, '')
  let { outputText } = ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React,
  } })
  outputText = outputText.replace(/import ([\s\S]*?) from ['"]([^'"]+)['"];?/g, (match, bindings, path) => {
    if (path === 'react') return `const ${bindings} = globalThis.__cakeTestHooks;`
    if (path.startsWith('./components/')) return bindings.replace(/[{}]/g, '').split(',').filter(n => n.trim()).map(n => `const ${n.trim()} = '${n.trim()}';`).join('\n')
    if (path === './hooks/useSoundEffects') return 'const useSoundEffects = () => () => {};'
    if (/\.(png|jpg|mp3)$/.test(path)) return `const ${bindings} = ${JSON.stringify(path)};`
    if (path.startsWith('.')) return `import ${bindings} from '${load(new URL(path + '.ts', url))}';`
    return match
  })
  outputText = 'const React = { Fragment: "fragment", createElement: (type, props, ...children) => ({type, props: {...props, children}}) };\n' + outputText
  const result = toUrl(outputText); cache.set(url.href, result); return result
}
const { default: App } = await import(load(new URL('../src/App.tsx', import.meta.url))).catch(error => { throw new Error(error.message) })
function setup(stage) {
  slots = []; let tree
  const render = () => { cursor = 0; tree = App() }
  const all = () => {
    const nodes = []
    const walk = value => { if (Array.isArray(value)) return value.forEach(walk); if (value?.props) { nodes.push(value); walk(value.props.children) } }
    walk(tree); return nodes
  }
  const find = type => all().find(n => n.type === type)?.props
  const act = fn => { fn(); render() }
  const serve = () => all().find(n => n.props.className?.includes('serve-button'))?.props
  render()
  assert.equal(find('StageSelectScreen').maxUnlockedStage, 7)
  assert.equal(find('LogExport'), undefined)
  act(() => find('StageSelectScreen').onSelectStage(stage))
  if (find('GuidedTutorial').practice) act(() => find('GuidedTutorial').onSkip())
  assert.equal(find('GuidedTutorial').step, null)
  return { find, act, serve }
}
function cutAndMove(h, angle) {
  h.act(() => h.find('CakeBoard').onCutCake(12, [0, angle]))
  const piece = h.find('CakeBoard').pieces.find(p => p.startAngle === 0 && p.endAngle === angle)
  assert.ok(piece)
  h.act(() => h.find('CakeBoard').onMovePieceToTray(piece))
}
test('2種類のトレー・まな板を切替と返却で保持して販売できる', () => {
  const h = setup(6)
  cutAndMove(h, 90)
  const shortPiece = h.find('Tray').selectedPieces[0]
  h.act(() => h.find('CakeSelector').onSelectCake('chocolate'))
  assert.equal(h.find('Tray').selectedPieces[0], shortPiece)
  cutAndMove(h, 120)
  assert.equal(h.find('Tray').selectedPieces.length, 2)
  assert.equal(new Set(h.find('Tray').selectedPieces.map(p => p.id)).size, 2)
  assert.ok(h.serve().className.includes('is-ready'))
  h.act(() => h.find('CakeSelector').onSelectCake('shortcake'))
  assert.equal(h.find('CakeBoard').pieces.length, 1)
  const chocolate = h.find('Tray').selectedPieces.find(p => p.cakeKind === 'chocolate')
  h.act(() => h.find('Tray').onRemovePiece(chocolate))
  assert.equal(h.find('CakeBoard').pieces.length, 1)
  h.act(() => h.find('CakeSelector').onSelectCake('chocolate'))
  assert.equal(h.find('CakeBoard').pieces.length, 2)
  h.act(() => h.find('CakeBoard').onMovePieceToTray(chocolate))
  assert.ok(h.serve().className.includes('is-ready'))
  h.act(() => h.serve().onClick())
  assert.equal(h.find('ResultMessage').result.combo, 1)
  assert.equal(h.find('Tray').selectedPieces.length, 0)
  h.act(() => h.find('CakeSelector').onSelectCake('shortcake'))
  assert.equal(h.find('CakeBoard').pieces.length, 1)
  assert.equal(h.find('CakeBoard').pieces[0].fraction.numerator, 1)
  assert.equal(h.find('CakeBoard').pieces[0].fraction.denominator, 1)
})
test('途中のチュートリアル後も、表示中でなかったケーキの状態を復元', () => {
  const h = setup(6)
  cutAndMove(h, 90)
  h.act(() => h.find('CakeSelector').onSelectCake('chocolate'))
  h.act(() => h.find('HelpMenu').onOpenTutorial())
  for (let i = 0; i < 3; i++) h.act(() => h.find('GuidedTutorial').onAdvance())
  cutAndMove(h, 180)
  h.act(() => h.find('GameControls').onChangeInteractionMode('move'))
  // Set the guided transfer step by returning and moving its example piece.
  const example = h.find('Tray').selectedPieces[0]
  h.act(() => h.find('Tray').onRemovePiece(example))
  h.act(() => h.find('CakeBoard').onMovePieceToTray(example))
  h.act(() => h.serve().onClick())
  assert.equal(h.find('GuidedTutorial').step, 'quarter-intro')
  h.act(() => h.find('GuidedTutorial').onSkip())
  h.act(() => h.find('CakeSelector').onSelectCake('shortcake'))
  assert.equal(h.find('CakeBoard').pieces.length, 1)
  assert.equal(h.find('CakeBoard').pieces[0].fraction.numerator / h.find('CakeBoard').pieces[0].fraction.denominator, 3 / 4)
  assert.equal(h.find('Tray').selectedPieces.length, 1)
})
const { findSolution } = await import('./topping-solution.mjs')
test('ランダムなトッピングを切らずに分け、返却しても保持して販売できる', () => {
  const h = setup(2)
  assert.equal(h.find('CakeSelector'), undefined)
  assert.equal(h.find('ToppingControls'), undefined)
  const toppings=h.find('CakeBoard').toppings
  const {cells,cuts}=findSolution(h.find('OrderBubble').order,toppings)
  h.act(()=>h.find('CakeBoard').onCutCake(12,cuts))
  const selected=h.find('CakeBoard').pieces.filter(p=>cells[Math.floor((p.startAngle+0.01)%360/30)])
  for(const p of selected) h.act(()=>h.find('CakeBoard').onMovePieceToTray(p))
  const piece=h.find('Tray').selectedPieces[0]
  h.act(()=>h.find('Tray').onRemovePiece(piece))
  h.act(()=>h.find('CakeBoard').onMovePieceToTray(piece))
  assert.deepEqual(h.find('Tray').selectedPieces.find(p=>p.id===piece.id).toppings,piece.toppings)
  assert.ok(h.serve().className.includes('is-ready'))
  h.act(()=>h.serve().onClick())
  assert.equal(h.find('ResultMessage').result.combo,1)
  assert.equal(h.find('Tray').selectedPieces.length,0)
  assert.notDeepEqual(h.find('CakeBoard').toppings,toppings)
})

test('総合ステージで全6課題を続けて販売し、注文と配置が正常に切り替わる', () => {
  const h=setup(7), categories=new Set()
  for(let i=0;i<6;i++) {
    const order=h.find('OrderBubble').order
    categories.add(order.items?'two':order.toppingRequest?'topping':order.id.includes('random-piece-count')?'random':order.perfectPieceCount?'count':order.recipePieces?'recipe':'basic')
    if(order.items) {
      for(const item of order.items) {
        h.act(()=>h.find('CakeSelector').onSelectCake(item.cakeKind))
        cutAndMove(h,item.target.numerator/item.target.denominator*360)
      }
    } else {
      h.act(()=>h.find('CakeSelector').onSelectCake(order.cakeKind))
      if(order.toppingRequest) {
        const {cells,cuts}=findSolution(order,h.find('CakeBoard').toppings)
        h.act(()=>h.find('CakeBoard').onCutCake(12,cuts))
        const selected=h.find('CakeBoard').pieces.filter(p=>cells[Math.floor((p.startAngle+0.01)%360/30)])
        for(const p of selected) h.act(()=>h.find('CakeBoard').onMovePieceToTray(p))
      } else if(order.pieceSizeRule) {
        const units=order.target.numerator/order.target.denominator*12
        const sizes=order.pieceSizeRule==='equal' ? [units/3,units/3,units/3]
          : order.pieceSizeRule==='double' ? [units/3,units*2/3]
          : order.pieceSizeRule==='triple' ? [units/4,units*3/4]
          : order.pieceSizeRule==='difference-twelfth' ? [(units-1)/2,(units+1)/2]
          : order.pieceSizeRule==='pair-double' ? [units/4,units/4,units/2] : [1,2,units-3]
        let angle=0
        const cuts=[0,...sizes.map(n=>angle+=n*30)]
        h.act(()=>h.find('CakeBoard').onCutCake(12,cuts))
        const pieces=h.find('CakeBoard').pieces.filter(p=>p.endAngle<=angle)
        for(const p of pieces) h.act(()=>h.find('CakeBoard').onMovePieceToTray(p))
      } else cutAndMove(h,order.target.numerator/order.target.denominator*360)
    }
    h.act(()=>h.serve().onClick())
    if(h.find('ResultMessage').result.kind==='warning') h.act(()=>h.find('ResultMessage').onConfirm())
    assert.equal(h.find('ResultMessage').result.combo,i+1)
    h.act(()=>h.find('ResultMessage').onDismiss())
  }
  assert.equal(categories.size,6)
})
test('2種類注文は足りないケーキだけを具体的に案内する',()=>{
 const h=setup(6)
 const order=h.find('OrderBubble').order
 const item=order.items.find(i=>i.cakeKind==='shortcake')
 cutAndMove(h,item.target.numerator/item.target.denominator*360)
 h.act(()=>h.serve().onClick())
 const result=h.find('ResultMessage').result
 assert.equal(result.kind,'try-again')
 assert.match(result.detail,/チョコレートケーキが足りない/)
 assert.doesNotMatch(result.detail,/ショートケーキが/)
})
test('ステージ3の出題にトッピングを切らない条件を付けない',()=>{
 const h=setup(2)
 assert.equal(h.find('OrderBubble').order.toppingRequest.requireIntact,false)
})

test('ケーキ名の強調はチョコを注文できるステージ4以降だけ', () => {
  for (let stage = 0; stage < 8; stage++) {
    const h = setup(stage)
    assert.equal(h.find('OrderBubble').emphasizeCakeKind, stage >= 3)
  }
})

test('ステージ4と5は解放後に両方の種類を注文できる', () => {
  for (const stage of [3, 4]) {
    const h = setup(stage)
    const kinds = []
    for (let i = 0; i < 4; i++) {
      const order = h.find('OrderBubble').order
      kinds.push(order.cakeKind)
      h.act(() => h.find('CakeSelector').onSelectCake(order.cakeKind))
      cutAndMove(h, 360 * order.target.numerator / order.target.denominator)
      h.act(() => h.serve().onClick())
      if (h.find('ResultMessage').result.kind === 'warning') h.act(() => h.find('ResultMessage').onConfirm())
      assert.equal(h.find('ResultMessage').result.combo, i + 1)
      h.act(() => h.find('ResultMessage').onDismiss())
    }
    assert.ok(kinds.includes('shortcake'))
    assert.ok(kinds.includes('chocolate'))
  }
})

test('同じステージの再獲得とクリア時にも今回のトロフィー数を残す', () => {
  const h = setup(0)
  const counts = []
  for (let i = 0; i < 3; i++) {
    const order = h.find('OrderBubble').order
    cutAndMove(h, 360 * order.target.numerator / order.target.denominator)
    h.act(() => h.serve().onClick())
    if (i < 2) {
      const result = h.find('ResultMessage').result
      const count = result.highlights.find(text => text.startsWith('トロフィー '))
      if (result.trophyHint) assert.ok(count)
      counts.push(count)
      h.act(() => h.find('ResultMessage').onDismiss())
    } else {
      const summary = h.find('StageResultModal').summary
      assert.ok(summary.newTrophyCount > 0)
    }
  }
  assert.ok(counts[0])
})
test('チュートリアルは中心まで2回切って1/4を作るまでカットを続ける', () => {
 const h = setup(0)
 h.act(() => h.find('HelpMenu').onOpenTutorial())
 for (let i=0;i<3;i++) h.act(() => h.find('GuidedTutorial').onAdvance())
 assert.equal(h.find('OrderBubble').order.target.denominator,2)
 assert.equal(h.find('CakeBoard').currentCuts,2)
 h.act(() => h.find('CakeBoard').onCutCake(h.find('CakeBoard').currentCuts,[0,180]))
 h.act(() => h.find('GameControls').onChangeInteractionMode('move'))
 const half=h.find('CakeBoard').pieces[0]
 h.act(() => h.find('CakeBoard').onMovePieceToTray(half))
 h.act(() => h.serve().onClick())
 assert.equal(h.find('GuidedTutorial').step,'quarter-intro')
 h.act(() => h.find('GuidedTutorial').onAdvance())
 assert.equal(h.find('OrderBubble').order.target.denominator,4)
 assert.equal(h.find('CakeBoard').currentCuts,4)
 assert.equal(h.find('Tray').selectedPieces.length,0)
 assert.equal(h.find('GuidedTutorial').step,'cut')
 h.act(() => h.find('CakeBoard').onCutCake(h.find('CakeBoard').currentCuts,[0]))
 assert.equal(h.find('GuidedTutorial').step,'cut')
 h.act(() => h.find('CakeBoard').onCutCake(h.find('CakeBoard').currentCuts,[90]))
 assert.equal(h.find('GuidedTutorial').step,'move-mode')
 h.act(() => h.find('GameControls').onChangeInteractionMode('move'))
 const piece=h.find('CakeBoard').pieces.find(p=>p.fraction.numerator*4===p.fraction.denominator)
 h.act(() => h.find('CakeBoard').onMovePieceToTray(piece))
 h.act(() => h.serve().onClick())
 assert.equal(h.find('GuidedTutorial').step,'combo')
 assert.equal(h.find('CakeBoard').dimOtherTutorialPieces,false)
})
test('チュートリアルでは3/4を運べず1/4だけをわたせる', () => {
 const h=setup(0)
 h.act(()=>h.find('HelpMenu').onOpenTutorial())
 for(let i=0;i<3;i++) h.act(()=>h.find('GuidedTutorial').onAdvance())
 h.act(()=>h.find('CakeBoard').onCutCake(2,[0,180]))
 h.act(()=>h.find('GameControls').onChangeInteractionMode('move'))
 h.act(()=>h.find('CakeBoard').onMovePieceToTray(h.find('CakeBoard').pieces[0]))
 h.act(()=>h.serve().onClick())
 h.act(()=>h.find('GuidedTutorial').onAdvance())
 assert.equal(h.find('GuidedTutorial').step,'cut')
 const layout=h.find('CakeBoard').toppings.map(t=>t.angle)
 assert.deepEqual(layout,[45,135,225])
 h.act(()=>h.find('CakeBoard').onCutCake(4,[0]))
 h.act(()=>h.find('CakeBoard').onCutCake(4,[90]))
 h.act(()=>h.find('GameControls').onChangeInteractionMode('move'))
 const wrong=h.find('CakeBoard').pieces.find(p=>p.fraction.numerator*4===p.fraction.denominator*3)
 h.act(()=>h.find('CakeBoard').onMovePieceToTray(wrong))
 assert.equal(h.find('Tray').selectedPieces.length,0)
 assert.equal(h.find('GuidedTutorial').step,'move-piece')
 assert.equal(h.find('CakeBoard').tutorialPieceDenominator,4)
 assert.equal(h.find('CakeBoard').dimOtherTutorialPieces,true)
 const quarter=h.find('CakeBoard').pieces.find(p=>p.fraction.numerator*4===p.fraction.denominator)
 assert.deepEqual(quarter.cutToppingIds,[])
 h.act(()=>h.find('CakeBoard').onMovePieceToTray(quarter))
 h.act(()=>h.serve().onClick())
 assert.equal(h.find('GuidedTutorial').step,'combo')
 assert.deepEqual(h.find('CakeBoard').toppings.map(t=>t.angle),layout)
})

for (const [stage, cuts, angles, sizes] of [
  [2, 3, [0, 120, 240], [3]],
  [3, 6, [0, 120, 180], [6, 3]],
  [4, 4, [0, 90, 180, 270], [4, 4, 4]],
]) {
  test(`ステージ${stage + 1}の練習で切って運び、わたすと元の注文に戻る`, () => {
    const h = setup(stage)
    const original = h.find('OrderBubble').order
    const guide = () => h.find('GuidedTutorial')
    const board = () => h.find('CakeBoard')
    h.act(() => h.find('HelpMenu').onPractice())
    h.act(() => guide().onAdvance())
    assert.equal(board().currentCuts, cuts)
    for (const a of angles) {
      assert.equal(guide().step, 'cut')
      h.act(() => board().onCutCake(cuts, [a]))
    }
    assert.equal(guide().step, 'move-mode')
    h.act(() => h.find('GameControls').onChangeInteractionMode('move'))
    if (stage === 2) {
      const wrong = board().pieces.find(p => p.startAngle === 0)
      h.act(() => board().onMovePieceToTray(wrong))
      assert.equal(guide().step, 'serve')
      h.act(() => h.find('Tray').onRemovePiece(h.find('Tray').selectedPieces[0]))
      assert.equal(guide().step, 'move-piece')
      assert.equal(h.find('Tray').selectedPieces.length, 0)
      assert.equal(board().pieces.length, 3)
      h.act(() => board().onMovePieceToTray(wrong))
      h.act(() => h.serve().onClick())
      assert.equal(h.find('ResultMessage').result.kind, 'try-again')
      h.act(() => h.find('ResultMessage').onDismiss())
      assert.equal(guide().step, 'move-piece')
      assert.equal(board().pieces.length, 3)
    }
    for (const d of sizes) {
      assert.equal(guide().step, 'move-piece')
      const piece = board().pieces.find(p => p.fraction.numerator * d === p.fraction.denominator && (stage !== 2 || p.startAngle === 120))
      assert.ok(piece)
      h.act(() => board().onMovePieceToTray(piece))
    }
    assert.equal(guide().step, 'serve')
    h.act(() => h.serve().onClick())
    assert.equal(guide().step, 'practice-complete')
    h.act(() => guide().onAdvance())
    assert.equal(guide().step, null)
    assert.equal(h.find('OrderBubble').order.id, original.id)
    assert.equal(h.find('Tray').selectedPieces.length, 0)
  })
}

test('ステージ3は下の1/3だけを切り出してわたせる', () => {
  for (const angles of [[120, 240], [240, 120]]) {
    const h = setup(2)
    const guide = () => h.find('GuidedTutorial')
    const board = () => h.find('CakeBoard')
    h.act(() => h.find('HelpMenu').onPractice())
    h.act(() => guide().onAdvance())
    for (const angle of angles) h.act(() => board().onCutCake(3, [angle]))
    assert.equal(guide().step, 'move-mode')
    assert.equal(board().pieces.length, 2)
    h.act(() => h.find('GameControls').onChangeInteractionMode('move'))
    const slice = board().pieces.find(p => p.startAngle === 120)
    h.act(() => board().onMovePieceToTray(slice))
    h.act(() => h.serve().onClick())
    assert.equal(guide().step, 'practice-complete')
    h.act(() => guide().onAdvance())
    assert.equal(guide().step, null)
  }
})
