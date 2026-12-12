import { Artwork } from './Artwork';
import './StageSelect.css';
import { useEffect, useRef, useState } from 'react';
import { COURSE, mapNo, UNIT_LABEL, type CourseNode, type CourseStage, type NodeRef } from '../logic/course';
import { nodeStatus, type NodeStatus } from '../logic/progress';
import type { Zukan } from '../logic/zukan';
import { GunLayer, GUN_MUZZLE } from './GunLayer';
import type { Shooter } from '../logic/types';
import { playSettings, shooterOf, type Settings } from './settings';
import { sfxMiss, sfxShot, unlockAudio } from './sound';
import { Spotlight, TutorialGlow } from './TutorialBubble';

/**
 * マップの問題の下に出す、射撃タイプの名前。遊び方（動く的など）は出さない
 * （輪投げのように的が動かない射撃タイプもあり、遊び方の名前だと混乱させるため）。
 * 展示モードではコースの表で問題ごとに決めた射撃タイプ、ふだんの画面では今の設定の射撃タイプ（#46）。
 */
export function shooterLabel(node: Pick<CourseNode, 'variant' | 'shooter'>, settings: Settings, exhibit: boolean): string {
  const shooter = shooterOf(node.variant, playSettings(node, settings, exhibit));
  return shooter === 'tap' ? 'タップ' : MAP_SHOOTER_LABEL[shooter];
}

/** マップの字は SVG なのでルビが振れない。漢字を使わない短い名前にする（#71）。設定パネルは SHOOTER_LABEL（漢字）のまま */
const MAP_SHOOTER_LABEL: Record<Shooter, string> = {
  gun: 'コルク',
  sling: 'パチンコ',
  ring: 'わなげ',
};

interface Props {
  /** いま遊んでいる（最後に遊んだ）問題 */
  current: NodeRef;
  zukan: Zukan;
  /** その人が1発以上撃った問題の id（挑戦済みを出すため） */
  played: ReadonlySet<string>;
  /** 射撃タイプの名前を出すため */
  settings: Settings;
  /** 展示モードなら、問題ごとに決めた射撃タイプの名前を出す */
  exhibit: boolean;
  onSelect: (ref: NodeRef) => void;
  /** 的のないところを撃った（ログ用） */
  onMiss: () => void;
  /**
   * はじめの手引き（#15）：この問題だけ光らせ、ほかの場所では発射しない。
   * onSkip は「とばす」
   */
  guide?: { ref: NodeRef; onSkip: () => void } | null;
}

/** 問題の丸の上に出す進み具合（#44）。まだ遊んでいない問題には何も出さない */
const STATUS_TEXT: Record<NodeStatus, string> = {
  none: '',
  tried: 'プレイずみ', // SVG なのでルビが振れない。漢字を使わない（#71）
  cleared: 'クリア',
  complete: '★ クリア',
};

/** 問題の丸の位置。3つずつ横に並べる */
const ROW_GAP = 210;
const position = (i: number) => ({ x: 170 + (i % 3) * 330, y: 110 + Math.floor(i / 3) * ROW_GAP });

const TARGET_RADIUS = 48;
const GUIDE_PAD = 12;

/** 手引きでは、影になっていない的の円（余白を含む）だけが発射範囲。 */
export function mapGuideAllowsShot(point: { x: number; y: number }, worldStage: number, guide: NodeRef | null | undefined, pad = GUIDE_PAD): boolean {
  if (!guide) return true;
  const target = position(guide.index);
  return guide.stage === worldStage && Math.hypot(point.x - target.x, point.y - target.y) <= TARGET_RADIUS + pad;
}

function WorldMap({ world, current, zukan, played, settings, exhibit, guide, onSelect, onMiss, onShoot }: Props & { world: CourseStage; onShoot: (point: { x: number; y: number }, miss?: boolean) => boolean }) {
  const [aim, setAim] = useState<{ x: number; y: number } | null>(null);
  const [shot, setShot] = useState<number | null>(null);
  /** 外れたところに出す「スカッ」（#44）。id を変えて、続けて外しても出し直す */
  const [missAt, setMissAt] = useState<{ id: number; x: number; y: number } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const pointer = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const nodes = world.nodes;
  const rows = Math.ceil(nodes.length / 3);
  const height = Math.max(480, rows * ROW_GAP + 100);
  /** 手引きのあいだ、選べる問題か */
  const selectable = (i: number) => !guide || (guide.ref.stage === world.stage && guide.ref.index === i);
  const select = (i: number) => {
    if (timer.current || shot !== null || !selectable(i)) return;
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return;
    const target = position(i);
    const screen = new DOMPoint(target.x, target.y).matrixTransform(matrix);
    if (!onShoot({ x: screen.x, y: screen.y })) return;
    unlockAudio();
    sfxShot();
    setShot(i);
    setAim(null);
    timer.current = setTimeout(() => onSelect({ stage: world.stage, index: i }), 280);
  };
  /** 的のないところを撃った：コルクを飛ばして「スカッ」を出す。問題は選ばない */
  const miss = (p: { x: number; y: number }) => {
    if (guide || timer.current || shot !== null) return;
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return;
    const screen = new DOMPoint(p.x, p.y).matrixTransform(matrix);
    if (!onShoot({ x: screen.x, y: screen.y }, true)) return;
    unlockAudio();
    sfxShot();
    sfxMiss();
    onMiss();
    setMissAt((m) => ({ id: (m?.id ?? 0) + 1, ...p }));
  };
  const point = (event: React.PointerEvent<SVGSVGElement>) => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return null;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: p.x, y: p.y };
  };
  const allowsShot = (p: { x: number; y: number }) => {
    const matrix = svg.current?.getScreenCTM();
    // Spotlightの余白は画面上のpx。SVGの倍率を戻して同じ円に合わせる。
    const scale = matrix ? Math.hypot(matrix.a, matrix.b) : 1;
    return mapGuideAllowsShot(p, world.stage, guide?.ref, GUIDE_PAD / (scale || 1));
  };
  const cancel = () => { pointer.current = null; setAim(null); };
  return (
      <div className="stage-map-scroll">
        <svg ref={svg} className="stage-map" style={{ minHeight: rows * 160 }} viewBox={`0 0 1000 ${height}`} aria-label={`ステージ${world.stage}の問題マップ`}
          onPointerDown={(event) => {
            if (pointer.current !== null || shot !== null || event.button !== 0) return;
            const start = point(event);
            if (!start || !allowsShot(start)) return;
            if (event.pointerType !== 'touch') event.preventDefault();
            unlockAudio(); pointer.current = event.pointerId;
            event.currentTarget.setPointerCapture(event.pointerId); setAim(point(event));
          }}
          onPointerMove={(event) => { if (pointer.current === event.pointerId) setAim(point(event)); }}
          onPointerUp={(event) => {
            if (pointer.current !== event.pointerId) return;
            const p = point(event); cancel(); event.currentTarget.releasePointerCapture(event.pointerId);
            if (!p || !allowsShot(p)) return;
            if (guide) { select(guide.ref.index); return; }
            const hit = nodes.findIndex((_, i) => Math.hypot(position(i).x - p.x, position(i).y - p.y) <= 48);
            if (hit >= 0 && selectable(hit)) select(hit);
            else miss(p);
          }} onPointerCancel={cancel} onLostPointerCapture={cancel}>
          <rect width="1000" height={height} fill="var(--booth)" />
          {Array.from({ length: rows }, (_, row) => (
            <rect key={`lane-${row}`} x={36} y={position(row * 3).y + 74} width={928} height={14} rx={5} className="shelf stage-lane" pointerEvents="none" />
          ))}
          {nodes.map((node, i) => {
            const p = position(i);
            const label = mapNo({ stage: world.stage, index: i });
            const status = nodeStatus(zukan, node, played.has(node.problemId));
            const isCurrent = current.stage === world.stage && current.index === i;
            const shooter = shooterLabel(node, settings, exhibit);
            return <g key={node.problemId} transform={`translate(${p.x} ${p.y})`} className={`stage-node ${isCurrent ? 'current' : ''} status-${status} ${guide && selectable(i) ? 'tutorial-target' : ''}`} role="button" tabIndex={shot === null && selectable(i) ? 0 : -1}
              aria-label={`${label} ${shooter} ${STATUS_TEXT[status]}`.trim()} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (selectable(i)) select(i); } }}>
              <rect x="-6" y="32" width="12" height="42" rx="3" fill="var(--stand)" />
              <circle r="48" className="stage-target" />
              <Artwork name="target-red" x={-48} y={-48} width={96} height={96} />
              {guide && selectable(i) && shot === null && <TutorialGlow r={62} />}
              <text textAnchor="middle" y="9" className="stage-node-number">{label}</text>
              <text textAnchor="middle" y="-64" className="stage-node-state">{shot === i ? 'スタート！' : STATUS_TEXT[status]}</text>
              <text textAnchor="middle" y="114" className="stage-node-play">{shooter}</text>
            </g>;
          })}
          {missAt && <text key={missAt.id} x={missAt.x} y={missAt.y} className="pop pop-miss" pointerEvents="none">スカッ</text>}
          {aim && <g className="reticle" transform={`translate(${aim.x} ${aim.y})`} pointerEvents="none"><circle r="24" /><line x1={-35} x2={35} y1={0} y2={0} /><line x1={0} x2={0} y1={-35} y2={35} /><circle r="3" className="dot" /></g>}
        </svg>
      </div>
  );
}


export function StageSelect(props: Props) {
  const [world, setWorld] = useState(() => Math.max(0, COURSE.findIndex((s) => s.stage === props.current.stage)));
  const pages = useRef<HTMLDivElement>(null);
  const fixedLayer = useRef<SVGSVGElement>(null);
  const [shot, setShot] = useState<{ id: number; x: number; y: number } | null>(null);
  const shotStarted = useRef(false);
  const missTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (missTimer.current) clearTimeout(missTimer.current); }, []);
  /** コルクを飛ばす。外れ（miss）なら、少したってからまた撃てるようにする */
  const onShoot = (screen: { x: number; y: number }, miss = false) => {
    if (shotStarted.current || (props.guide && miss)) return false;
    const matrix = fixedLayer.current?.getScreenCTM();
    if (!matrix) return false;
    const target = new DOMPoint(screen.x, screen.y).matrixTransform(matrix.inverse());
    shotStarted.current = true;
    setShot((s) => ({ id: (s?.id ?? 0) + 1, x: target.x, y: target.y }));
    if (miss) {
      missTimer.current = setTimeout(() => {
        shotStarted.current = false;
        setShot(null);
      }, 450);
    }
    return true;
  };
  // 開いたときは、いまの問題があるステージのページを出す
  useEffect(() => {
    const el = pages.current;
    if (el) el.scrollLeft = world * (el.firstElementChild?.clientWidth ?? el.clientWidth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const lockedStage = props.guide?.ref.stage;
  useEffect(() => {
    if (lockedStage === undefined || !pages.current) return;
    const el = pages.current;
    const lockedWorld = Math.max(0, COURSE.findIndex((s) => s.stage === lockedStage));
    const align = () => { el.scrollLeft = lockedWorld * (el.firstElementChild?.clientWidth ?? el.clientWidth); };
    const blockWheel = (e: WheelEvent) => e.preventDefault();
    align();
    setWorld(lockedWorld);
    el.addEventListener('wheel', blockWheel, { passive: false });
    const observer = new ResizeObserver(align);
    observer.observe(el);
    return () => { el.removeEventListener('wheel', blockWheel); observer.disconnect(); };
  }, [lockedStage]);
  const goTo = (i: number) => {
    if (props.guide) return;
    const el = pages.current;
    if (el) el.scrollTo({ left: i * (el.firstElementChild?.clientWidth ?? el.clientWidth), behavior: 'smooth' });
  };
  const last = COURSE.length - 1;
  return (
    <main className="stage-select">
      <div className="stage-select-heading">
        <div><h1>ステージを えらぼう</h1><p><ruby>左右<rt>さゆう</rt></ruby>に スクロールして <ruby>移動<rt>いどう</rt></ruby>。まとを ねらって はなそう！</p></div>

      </div>
      <div className={`stage-map-viewport ${shot ? 'is-shooting' : ''} ${props.guide ? 'is-guided' : ''}`}>
        {props.guide && !shot && <Spotlight selector=".stage-node.tutorial-target .stage-target" pad={GUIDE_PAD} round onSkip={props.guide.onSkip}>
          <b>{mapNo(props.guide.ref)}</b> を ねらって うとう
        </Spotlight>}
        <button className="stage-edge-arrow stage-edge-prev" aria-label="前のステージ" disabled={!!props.guide || shot !== null || world === 0} onClick={() => goTo(world - 1)}>‹</button>
        <button className="stage-edge-arrow stage-edge-next" aria-label="次のステージ" disabled={!!props.guide || shot !== null || world === last} onClick={() => goTo(world + 1)}>›</button>
      <div className="stage-pages" ref={pages} tabIndex={0} aria-label="左右にスクロールしてステージを選択"
        onScroll={(event) => {
          const el = event.currentTarget;
          if (props.guide) {
            const index = Math.max(0, COURSE.findIndex((s) => s.stage === props.guide!.ref.stage));
            const left = index * (el.firstElementChild?.clientWidth ?? el.clientWidth);
            if (Math.abs(el.scrollLeft - left) > 1) el.scrollLeft = left;
            return;
          }
          setWorld(Math.max(0, Math.min(last, Math.round(el.scrollLeft / (el.firstElementChild?.clientWidth ?? el.clientWidth)))));
        }}
        onKeyDown={(event) => {
          if (props.guide && ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) {
            if (event.key !== ' ' || event.target === event.currentTarget) event.preventDefault();
            return;
          }
          if (event.target !== event.currentTarget) return;
          if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            event.preventDefault();
            goTo(Math.max(0, Math.min(last, world + (event.key === 'ArrowRight' ? 1 : -1))));
          }
        }}>
        {COURSE.map((s) => <section className="stage-page" key={s.stage} aria-label={`ステージ ${s.stage} ${UNIT_LABEL[s.unit]}`}>
          <h2 className="stage-world-title">ステージ {s.stage}　<span className="stage-world-unit">{UNIT_LABEL[s.unit]}</span></h2>
          <WorldMap {...props} world={s} onShoot={onShoot} />
        </section>)}
      </div>
        <svg ref={fixedLayer} className="stage-fixed-layer" viewBox="0 0 1000 480" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
          <GunLayer />
          {shot && <g key={shot.id}><Artwork name="cork" x={-7} y={-9} width={14} height={18} /><animateMotion dur="0.25s" fill="freeze" path={`M${GUN_MUZZLE.x} ${GUN_MUZZLE.y} L${shot.x} ${shot.y}`} /></g>}
        </svg>
      </div>

    </main>
  );
}
