import { Artwork } from './Artwork';
import { coachPull, PullCoach, TutorialGlow } from './TutorialBubble';
import { FestivalDecor } from './FestivalDecor';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  assistMultiplier,
  FIELD_H,
  FIELD_W,
  hitTest,
  isInsideField,
  layoutTargets,
  swayOffset,
  targetPosition,
  UNIFORM_RADIUS,
  type HitCircle,
} from '../logic/hit';
import {
  createLane,
  LANE_Y,
  laneGeometry,
  markHit,
  slotX,
  standingCards,
  stepLane,
  usefulCards,
  type LaneContext,
  type LaneState,
} from '../logic/lane';
import { targetLabel, type Calc } from '../logic/ops';
import {
  createRise,
  hitRise,
  isHittable,
  RISE_POSITIONS,
  RISE_Y,
  riseSlotPlace,
  stepRise,
  swapRise,
  type RiseContext,
  type RiseState,
} from '../logic/rise';
import { LAUNCHER, normalizeAngle, launchBall, launchFromPull, stepBall, type Ball, type Launch } from '../logic/sling';
import type { Problem, Variant } from '../logic/types';
import { INSTRUCTION, shooterOf, type Settings } from './settings';
import { GunLayer, GUN_MUZZLE } from './GunLayer';
import { HintGlow, useHintGlow, type HintMark } from './HintGlow';
import { AmmoLayer } from './AmmoLayer';
import { LaneBoard, boardPlace } from './LaneBoard';
import { LaneLayer } from './LaneLayer';
import { RiseLayer } from './RiseLayer';
import { SlingLayer } from './SlingLayer';
import { TargetMark } from './TargetMark';
import { sfxHit, sfxMiss, sfxRise, sfxShot, sfxSling, unlockAudio } from './sound';

export interface ShotInfo {
  /** 照準の位置（フィールド単位） */
  aim: { x: number; y: number };
  targetId: string | null;
  /** 当たり判定の倍率 */
  assist: number;
  pointerType: string;
  /** 押してから離すまで（狙っていた時間）のミリ秒。A（タップ）は null */
  aimMs: number | null;
  /** 押し始めた時刻（performance.now()）。タップは押した時刻 */
  pressedAt: number;
  /** パチンコ・輪投げのときだけ（landing はフィールド単位。輪投げだけ） */
  launch?: { angleDeg: number; pull: number; flightMs: number; bounces?: number; landing?: { x: number; y: number } };
}

interface Props {
  problem: Problem;
  variant: Variant;
  settings: Settings;
  usedIds: string[];
  /** 計算の途中の状態（D でマイナスになる札を出さないため・役立つ札を探すために使う） */
  calc: Calc;
  shotsLeft: number;
  /** false のあいだは撃てない（クリア演出中など） */
  active: boolean;
  /** ヒントで光らせる的（#57） */
  hint: HintMark | null;
  /** はじめの手引き（#15）：この的だけ光らせ、ほかの的は押しても何も起きない（弾も減らない）。A（タップ）だけ */
  tutorialTarget?: string | null;
  /**
   * 狙い方の手引き（#15）：パチンコで、この的に当たる引き方を見せて、その通り引いてもらう。
   * 手引きのあいだは的の動きを止める。決めた位置まで引かずに離したら撃たない（弾も減らない）
   */
  coachTarget?: string | null;
  /** 銃と最下段の棚の間に置く手引き。盤面と同じ座標で拡縮する。 */
  tutorialMessage?: ReactNode;
  onShot: (info: ShotInfo) => void;
}

interface Effect {
  id: number;
  /** コルクが飛んでいく先 */
  tx: number;
  ty: number;
  /** 文字を出す位置 */
  x: number;
  y: number;
  text: string;
  kind: 'hit' | 'miss';
  /** コルクが飛ぶ線を出すか（パチンコは弾そのものが見えているので出さない） */
  trail: boolean;
}

interface Aim {
  pointerId: number;
  pointerType: string;
  x: number;
  y: number;
  /** パチンコ：押しはじめた位置（ここからの引っ張りで向きを決める） */
  sx: number;
  sy: number;
  /** 押しはじめた時刻（performance.now）。狙っていた時間をログに残すため */
  downAt: number;
  /** 狙い方の手引きで、決めた位置まで引いて止めているか */
  locked?: boolean;
}

interface SlingFlight {
  kind: 'sling';
  elapsed: number;
  ball: Ball;
  launch: Launch;
  startedAt: number;
  pointerType: string;
  assist: number;
  trail: Array<{ x: number; y: number }>;
}

type Flight = SlingFlight;

/** A でタップを少し大目に拾う（指の太さ分） */
const TAP_TOLERANCE = 1.15;
/** 連打で2発同時に出ないようにする間（ミリ秒）。C は倒れるのを見せるため長め。 */
const COOLDOWN_MS: Record<Variant, number> = { A: 200, B: 250, C: 550, D: 250, E: 550 };
/** タッチのとき、指で隠れないように照準を指より上に出す（フィールド単位） */
const TOUCH_AIM_OFFSET = 90;
/** パチンコの揺れ：照準の揺れ幅 1 あたり何度ぶれるか */
const SLING_SWAY_DEG = 0.2;
/** 下端へ消えたあと、外れを表示するまでの間（秒）。 */
const BOTTOM_MISS_DELAY = 0.1;
/** コルクが飛び出す位置（画面の下の真ん中） */
const MUZZLE = GUN_MUZZLE;
const SLING_WALL_WIDTH = 12;
/** 狙い方の手引き（#15）で、押すところ（フィールドの単位）と、引く長さ */
const COACH_START = { x: FIELD_W / 2, y: 330 };
const COACH_PULL = 110;

export function Field({ problem, variant, settings, usedIds, calc, shotsLeft, active, hint, tutorialTarget = null, coachTarget = null, tutorialMessage, onShot }: Props) {
  const glowing = useHintGlow(hint);
  const svgRef = useRef<SVGSVGElement>(null);
  const riskMode = variant === 'C';
  const laneMode = variant === 'D';
  const riseMode = variant === 'E';
  const aimMode = variant !== 'A';
  const shooter = shooterOf(variant, settings);
  const slingMode = shooter === 'sling';
  /** 引っ張って撃つ（パチンコ。輪投げは RingField） */
  const pullMode = slingMode;
  const laneY = slingMode ? LANE_Y : 210;
  const placed = useMemo(
    () => layoutTargets(problem, { riskMode, sizeScale: settings.cSizeScale, singleRow: slingMode }),
    [problem, riskMode, settings.cSizeScale, slingMode],
  );
  const speed = riskMode ? settings.cMoveSpeed : 0;
  const [effects, setEffects] = useState<Effect[]>([]);
  const [aim, setAim] = useState<Aim | null>(null);
  const [shaking, setShaking] = useState(0);
  const lastShotAt = useRef(0);
  const effectSeq = useRef(0);
  /** 倒れた的は当たった場所で止める */
  const downAt = useRef(new Map<string, { x: number; y: number }>());
  /** パチンコ：飛んでいる弾（1発ずつ） */
  const flight = useRef<Flight | null>(null);
  const pendingMiss = useRef<{
    at: number;
    point: { x: number; y: number };
    assist: number;
    pointerType: string;
    launch: ShotInfo['launch'];
  } | null>(null);
  /**
   * いま撃った1発の「押してから離すまで」のミリ秒（ログ用）。離したときに決まる。
   * パチンコは当たり・外れが決まるまで次を撃てないので、そのときまで変わらない
   */
  const aimMsOfShot = useRef<number | null>(null);
  /** その1発を押し始めた時刻（ログの pressMs 用） */
  const pressedAtOfShot = useRef(0);
  /** 毎フレーム呼ぶ処理（最新の props を使うため、描画のたびに入れ替える） */
  const onFrame = useRef<(dt: number) => void>(() => {});

  // ---- 時計（動く的・照準の揺れ用）。C は当たった瞬間に少し止める（ヒットストップ）。
  const [clock, setClock] = useState(0);
  const clockRef = useRef(0);
  const freezeUntil = useRef(0);
  const needsClock = aimMode || speed > 0;
  useEffect(() => {
    if (!needsClock) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (now >= freezeUntil.current) {
        clockRef.current += dt;
        onFrame.current(dt);
      }
      setClock(clockRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [needsClock]);

  // ---- D：レーン。札の入れ替えは lane.ts、ここでは毎フレーム進めるだけ
  const geo = useMemo(() => laneGeometry(settings.laneVisible), [settings.laneVisible]);
  const useful = useMemo(
    () => (laneMode ? usefulCards(problem, calc, usedIds, shotsLeft) : new Set<string>()),
    [laneMode, problem, calc, usedIds, shotsLeft],
  );
  const laneCtx: LaneContext = {
    problem,
    geo,
    speed: settings.laneSpeed,
    calc,
    usedIds,
    useful,
    assistSec: settings.laneAssist ? settings.laneAssistSec : 0,
    rng: Math.random,
  };
  const lane = useRef<LaneState | null>(null);
  // 設定パネルで速さや的の数を変えたら、周回の数え方が変わるのでレーンを作り直す
  const laneKey = `${settings.laneVisible}:${settings.laneSpeed}`;
  const laneMadeFor = useRef('');
  if (laneMode && laneMadeFor.current !== laneKey) {
    lane.current = createLane(laneCtx, clockRef.current);
    laneMadeFor.current = laneKey;
  }

  // D・E の札の看板（#62）：SVG の大きさを測って、左の余白に入るときだけ出す
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = svgRef.current;
    if (!(laneMode || riseMode) || !el) return;
    const measure = () => setSvgSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [laneMode, riseMode]);

  // ---- E：置き場所。札の入れ替えは rise.ts、ここでは毎フレーム進めるだけ
  const riseCtx: RiseContext = { problem, calc, usedIds, rng: Math.random };
  const rise = useRef<RiseState | null>(null);
  // 設定パネルで立っている的の数を変えたら、置き場所を作り直す
  const riseMadeFor = useRef<number | null>(null);
  if (riseMode && riseMadeFor.current !== settings.riseStanding) {
    rise.current = createRise(riseCtx, RISE_POSITIONS, settings.riseStanding);
    riseMadeFor.current = settings.riseStanding;
  }

  // やり直しなどで消えたあとに、飛んでいた弾が1発ぶんとして数えられないようにする
  useEffect(
    () => () => {
      flight.current = null;
      onFrame.current = () => {};
    },
    [],
  );

  // 効果（ポップする数字など）は一定時間で消す
  useEffect(() => {
    if (effects.length === 0) return;
    const timer = setTimeout(() => setEffects((list) => list.slice(1)), 700);
    return () => clearTimeout(timer);
  }, [effects]);

  useEffect(() => {
    if (!shaking) return;
    const timer = setTimeout(() => setShaking(0), 300);
    return () => clearTimeout(timer);
  }, [shaking]);

  // 撃てなくなったら照準を消す
  useEffect(() => {
    if (!active) setAim(null);
  }, [active]);

  // 画面の外で離すと、離した通知（pointerup）が届かないことがある。
  // ウィンドウからフォーカスが外れた・タブが隠れたときも、撃たずに狙うのをやめる（押し直して狙い直す）
  const aiming = aim !== null;
  useEffect(() => {
    if (!aiming) return;
    const cancel = () => setAim(null);
    const onVisibility = () => {
      if (document.hidden) cancel();
    };
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [aiming]);

  const positionOf = (id: string, t: number) => {
    if (lane.current) {
      const slot = lane.current.slots.findIndex((s) => s.cardId === id);
      return { x: slotX(slot, t, geo, settings.laneSpeed), y: laneY };
    }
    if (rise.current) {
      const slot = rise.current.slots.findIndex((s) => s.cardId === id);
      const { x, y } = riseSlotPlace(slot);
      return { x, y };
    }
    const p = placed.find((x) => x.id === id)!;
    return downAt.current.get(id) ?? targetPosition(p, t, speed);
  };

  const radiusOf = (id: string) => {
    if (lane.current) return UNIFORM_RADIUS;
    if (rise.current) return riseSlotPlace(0).r;
    return placed.find((p) => p.id === id)!.r;
  };

  const toField = (e: React.PointerEvent): { x: number; y: number } | null => {
    const ctm = svgRef.current?.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const circlesAt = (t: number): HitCircle[] => {
    if (lane.current) {
      return standingCards(lane.current)
        .filter(({ cardId }) => !usedIds.includes(cardId))
        .map(({ slot, cardId }) => ({ id: cardId, x: slotX(slot, t, geo, settings.laneSpeed), y: laneY, r: UNIFORM_RADIUS }));
    }
    if (rise.current) {
      // 起き上がる途中の的には、まだ当たらない
      return rise.current.slots
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => isHittable(s, t) && !usedIds.includes(s.cardId!))
        .map(({ s, i }) => ({ id: s.cardId!, ...riseSlotPlace(i) }));
    }
    return placed.filter((p) => !usedIds.includes(p.id)).map((p) => ({ id: p.id, ...targetPosition(p, t, speed), r: p.r }));
  };

  const addEffect = (to: { x: number; y: number }, x: number, y: number, text: string, kind: Effect['kind']) => {
    effectSeq.current += 1;
    setEffects((list) => [
      ...list,
      { id: effectSeq.current, tx: to.x, ty: to.y, x, y, text, kind, trail: !pullMode },
    ]);
  };

  const canShoot = () =>
    active &&
    shotsLeft > 0 &&
    !flight.current &&
    !pendingMiss.current &&
    performance.now() - lastShotAt.current >= (pullMode ? 0 : COOLDOWN_MS[variant]);

  // D は当たり判定を広げない（救済は「役立つ札を流す」ほうで行う）
  const assistNow = () =>
    laneMode || riseMode || (riskMode && !settings.assistInC)
      ? 1
      : assistMultiplier(shotsLeft, settings.assistStrength);

  const fire = (
    point: { x: number; y: number },
    targetId: string | null,
    assist: number,
    pointerType: string,
    launch?: ShotInfo['launch'],
  ) => {
    lastShotAt.current = performance.now();
    if (!launch) sfxShot();
    if (targetId) {
      const t = problem.targets.find((x) => x.id === targetId)!;
      const pos = positionOf(targetId, clockRef.current);
      const r = radiusOf(targetId);
      // D は倒れた的の札が（見えないまま）流れていく。E は倒れて、別の場所に新しい的が起き上がる。それ以外は当たった場所で止める
      if (lane.current) lane.current = markHit(lane.current, targetId);
      else if (rise.current) rise.current = hitRise(rise.current, targetId, clockRef.current, settings.riseDelay, Math.random);
      else downAt.current.set(targetId, pos);
      addEffect(pos, pos.x, pos.y - r - 10, targetLabel(t.op, t.value), 'hit');
      // 当てたときの手応えは全部のバリエーションで同じ：一瞬止まる・揺れる・重い音・ぐらついて倒れる（#45）
      sfxHit();
      freezeUntil.current = performance.now() + 110;
      setShaking((s) => s + 1);
    } else {
      addEffect(point, point.x, point.y, 'スカッ', 'miss');
      sfxMiss();
    }
    onShot({ aim: point, targetId, assist, pointerType, aimMs: aimMsOfShot.current, pressedAt: pressedAtOfShot.current, launch });
  };

  // パチンコ：弾を進めて、的に当たるか外に出たら1発ぶんを確定する
  onFrame.current = (dt: number) => {
    if (lane.current) lane.current = stepLane(lane.current, clockRef.current, laneCtx);
    if (rise.current) {
      const before = rise.current;
      rise.current = stepRise(before, clockRef.current, riseCtx);
      // 新しい的が起き上がったら、小さな音を鳴らす
      if (rise.current.slots.some((s, i) => before.slots[i].reserved && s.cardId !== null)) sfxRise();
    }
    const pending = pendingMiss.current;
    if (pending) {
      if (clockRef.current >= pending.at) {
        pendingMiss.current = null;
        fire(pending.point, null, pending.assist, pending.pointerType, pending.launch);
      }
      return;
    }
    const f = flight.current;
    if (!f) return;
    const r = stepBall(f.ball, dt, circlesAt(clockRef.current), { bounce: settings.slingBounce, multiplier: f.assist });
    f.trail = [...f.trail.slice(-5), { x: f.ball.x, y: f.ball.y }];
    f.ball = r.ball;
    f.elapsed += dt;
    // 水平に撃つと左右を往復し続けるため、3秒で外れとして確定する。
    if (!r.hit && !r.exited && f.elapsed < 3) return;
    flight.current = null;
    const launch = {
      angleDeg: Math.round(f.launch.angleDeg * 10) / 10,
      pull: Math.round(f.launch.pull),
      flightMs: Math.round(performance.now() - f.startedAt),
      bounces: r.ball.bounces,
    };
    // 外れの「スカッ」は画面の中に出す
    const point = r.hit
      ? { x: r.ball.x, y: r.ball.y }
      : { x: Math.max(40, Math.min(FIELD_W - 40, r.ball.x)), y: Math.max(40, Math.min(FIELD_H - 40, r.ball.y)) };
    if (!r.hit && r.exited && r.ball.y > FIELD_H) {
      pendingMiss.current = { at: clockRef.current + BOTTOM_MISS_DELAY, point, assist: f.assist, pointerType: f.pointerType, launch };
    } else {
      fire(point, r.hit, f.assist, f.pointerType, launch);
    }
  };

  /** パチンコの飛ぶ角度（引っ張りの向き + 揺れ）。引っ張りが短いときは null */
  const slingLaunchOf = (a: Aim): Launch | null => {
    const l = launchFromPull(a.x - a.sx, a.y - a.sy, true);
    if (!l) return null;
    const jitter = swayOffset(clockRef.current, settings.swayAmplitude).dx * SLING_SWAY_DEG;
    return { ...l, angleDeg: normalizeAngle(l.angleDeg + jitter) };
  };

  /** 照準の最終位置（指の位置 + タッチのずれ + 揺れ） */
  const reticleOf = (a: Aim) => {
    const { dx, dy } = swayOffset(clockRef.current, settings.swayAmplitude);
    const offset = a.pointerType === 'touch' ? TOUCH_AIM_OFFSET : 0;
    return { x: a.x + dx, y: a.y - offset + dy };
  };

  // ---- 狙い方の手引き（#15）：押すところ（いつも同じ場所）と、そこから引く向き・長さ。的は止めておく
  const coach = coachTarget && slingMode && !usedIds.includes(coachTarget) ? coachTarget : null;
  const coachPlan = (() => {
    if (!coach) return null;
    const t = positionOf(coach, clockRef.current);
    const len = Math.hypot(t.x - LAUNCHER.x, t.y - LAUNCHER.y) || 1;
    // 弾は発射台から、引いた向きの反対へ飛ぶ。的に向けて飛ぶよう、的と反対向きに引く
    const vec = { x: (-(t.x - LAUNCHER.x) / len) * COACH_PULL, y: (-(t.y - LAUNCHER.y) / len) * COACH_PULL };
    return { target: t, r: radiusOf(coach), vec, start: COACH_START, end: { x: COACH_START.x + vec.x, y: COACH_START.y + vec.y } };
  })();
  useEffect(() => {
    if (!coach) return;
    freezeUntil.current = Infinity;
    return () => {
      if (freezeUntil.current === Infinity) freezeUntil.current = 0;
    };
  }, [coach]);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    unlockAudio();
    if (!canShoot()) return;
    const pt = toField(e);
    if (!pt) return;
    if (!aimMode) {
      // A：的をタップすれば必ず当たる。何もない所は弾を使わない。
      const hit = hitTest(pt, circlesAt(clockRef.current), TAP_TOLERANCE);
      // 手引きのあいだは、光らせた的のほかは押しても何も起きない
      if (tutorialTarget && hit !== tutorialTarget) return;
      aimMsOfShot.current = null;
      pressedAtOfShot.current = performance.now();
      if (hit) fire(pt, hit, 1, e.pointerType);
      return;
    }
    if (aim) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // 合成イベントなどでキャプチャできなくても狙えるようにする
    }
    // 狙い方の手引きでは、どこを押しても、決めた「押すところ」から引いたことにする
    const anchor = coachPlan ? coachPlan.start : pt;
    const c = coachPlan ? coachPull(pt, coachPlan.end, false) : { ...pt, locked: false };
    setAim({ pointerId: e.pointerId, pointerType: e.pointerType, x: c.x, y: c.y, sx: anchor.x, sy: anchor.y, downAt: performance.now(), locked: c.locked });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!aim || e.pointerId !== aim.pointerId) return;
    // ボタンが押されていない＝どこかで離したのに、離した通知が届かなかった。撃たずにやめる
    if (e.buttons === 0) {
      setAim(null);
      return;
    }
    const pt = toField(e);
    if (!pt) return;
    if (coachPlan) {
      const c = coachPull(pt, coachPlan.end, !!aim.locked);
      setAim({ ...aim, x: c.x, y: c.y, locked: c.locked });
    } else setAim({ ...aim, ...pt });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!aim || e.pointerId !== aim.pointerId) return;
    setAim(null);
    if (!canShoot()) return;
    aimMsOfShot.current = Math.round(performance.now() - aim.downAt);
    pressedAtOfShot.current = aim.downAt;
    if (slingMode) {
      // 狙い方の手引き：決めた位置まで引いて止めたときだけ、その引き方（揺れなし）で撃つ。届かずに離したら撃たない
      if (coachPlan && !aim.locked) return;
      // 短く引いただけなら撃たない（弾も減らない）
      const launch = coachPlan ? launchFromPull(coachPlan.vec.x, coachPlan.vec.y, true) : slingLaunchOf(aim);
      if (!launch) return;
      if (coachPlan) freezeUntil.current = 0;
      sfxSling();
      flight.current = {
        kind: 'sling',
        elapsed: 0,
        ball: launchBall(launch.angleDeg, settings.slingSpeed),
        launch,
        startedAt: performance.now(),
        pointerType: aim.pointerType,
        assist: assistNow(),
        trail: [],
      };
      return;
    }
    const point = reticleOf(aim);
    // 照準がフィールドの外にあるときに離したら、撃たない（弾も減らない）
    if (!isInsideField(point)) return;
    const assist = assistNow();
    const hit = hitTest(point, circlesAt(clockRef.current), assist);
    // 銃へ変更した1-1も、手引きで光らせた的以外では発射しない。
    if (tutorialTarget && hit !== tutorialTarget) return;
    fire(point, hit, assist, aim.pointerType);
  };

  /**
   * 撃たずに狙うのをやめる。指の追跡が外れたとき（lostpointercapture）にも呼ぶ。
   * 離した通知のあとにも追跡が外れた通知が来るが、照準を消すだけなので2回撃つことはない
   */
  const onPointerCancel = (e: React.PointerEvent) => {
    if (aim && e.pointerId === aim.pointerId) setAim(null);
  };

  // コルク銃の照準は、フィールドの外に出ているあいだは隠す（押したまま中に戻れば、また出る）
  const reticleAt = aim && !pullMode ? reticleOf(aim) : null;
  const reticle = reticleAt && isInsideField(reticleAt) ? reticleAt : null;
  const slingLaunch = aim && slingMode ? slingLaunchOf(aim) : null;
  const f = flight.current;
  const sf = f?.kind === 'sling' ? f : null;
  const view = slingMode
    ? { x: -SLING_WALL_WIDTH, width: FIELD_W + SLING_WALL_WIDTH * 2, height: FIELD_H }
    : { x: 0, width: FIELD_W, height: FIELD_H };
  const board = (laneMode || riseMode) && settings.laneBoard ? boardPlace(svgSize, view) : null;
  const rowYs = laneMode ? [laneY] : riseMode ? [RISE_Y] : [...new Set(placed.map((p) => p.y))];
  // E の「いれかえる」：撃てるとき・起き上がりきった的があるときだけ押せる
  const canSwap = !!rise.current && active && !f && rise.current.slots.some((s) => isHittable(s, clock));
  const onSwap = (e: React.PointerEvent) => {
    // フィールドの「押して狙う」を始めない
    e.stopPropagation();
    unlockAudio();
    if (!canSwap || !rise.current) return;
    rise.current = swapRise(rise.current, clockRef.current, settings.riseDelay, Math.random);
  };

  return (
    <div className={`field field-${variant} ${slingMode ? `field-sling ${settings.slingBounce ? '' : 'field-sling-no-bounce'}` : ''} ${shaking ? 'shake' : ''}`}>
      <svg
        ref={svgRef}
        viewBox={`${view.x} 0 ${view.width} ${view.height}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={onPointerCancel}
      >
        <rect x={0} y={0} width={FIELD_W} height={FIELD_H} className="booth-bg" />
        {slingMode && settings.slingBounce && <g className="sling-walls" pointerEvents="none" aria-hidden="true">
          <rect x={-SLING_WALL_WIDTH} y={0} width={SLING_WALL_WIDTH} height={FIELD_H} className="sling-wall" />
          <rect x={FIELD_W} y={0} width={SLING_WALL_WIDTH} height={FIELD_H} className="sling-wall" />
          <line x1={0} x2={0} y1={0} y2={FIELD_H} className="sling-wall-edge" />
          <line x1={FIELD_W} x2={FIELD_W} y1={0} y2={FIELD_H} className="sling-wall-edge" />
        </g>}
        <FestivalDecor instruction={INSTRUCTION[shooter]} />
        {board && <LaneBoard problem={problem} usedIds={usedIds} place={board} title={laneMode ? 'ながれる ふだ' : 'おきあがる ふだ'} />}
        {rowYs.map((y) => (
          <rect key={y} x={0} y={y + 74} width={FIELD_W} height={16} rx={4} className="shelf" />
        ))}
        {lane.current ? (
          <LaneLayer problem={problem} lane={lane.current} geo={geo} speed={settings.laneSpeed} clock={clock} y={laneY} hintSeq={hint?.seq ?? 0} glowing={glowing} />
        ) : rise.current ? (
          <RiseLayer problem={problem} rise={rise.current} hintSeq={hint?.seq ?? 0} glowing={glowing} />
        ) : (
          placed.map((p) => {
            const t = problem.targets.find((x) => x.id === p.id)!;
            const down = usedIds.includes(p.id);
            const { x, y } = positionOf(p.id, clock);
            return (
              <g key={p.id} transform={`translate(${x} ${y})`}>
                {riskMode && p.amp > 0 && !down && (
                  <line x1={-p.amp - x + p.x} x2={p.amp - x + p.x} y1={78} y2={78} className="rail" />
                )}
                <TargetMark op={t.op} value={t.value} r={p.r} className={down ? 'down' : ''} />
                {/* 手引き（#15）で、画面の上の的の位置を探すための目印（見えない） */}
                {!down && <circle r={p.r} fill="none" pointerEvents="none" data-target-id={p.id} />}
                {!down && glowing(p.id) && <HintGlow seq={hint!.seq} r={p.r + 14} />}
                {!down && tutorialTarget === p.id && <TutorialGlow r={p.r + 14} />}
              </g>
            );
          })
        )}
        {effects.map((ef) => (
          <g key={ef.id}>
            {ef.trail && (
              <g className="cork-shot"><Artwork name="cork" x={-7} y={-9} width={14} height={18} />
                <animateMotion dur="0.12s" fill="freeze" path={`M${MUZZLE.x},${MUZZLE.y} L${ef.tx},${ef.ty}`} />
              </g>
            )}
            <text x={ef.x} y={ef.y} className={`pop pop-${ef.kind} pop-big`}>
              {ef.text}
            </text>
          </g>
        ))}
        {rise.current && (
          <g
            className={`swap-btn ${canSwap ? '' : 'disabled'}`}
            transform={`translate(24 ${FIELD_H - 76})`}
            onPointerDown={onSwap}
            role="button"
            aria-label="いれかえる"
          >
            <rect width={200} height={56} rx={28} />
            <text x={100} y={28} dy="0.35em">
              いれかえる
            </text>
          </g>
        )}
        {aim && reticle && (
          <g className="reticle" transform={`translate(${reticle.x} ${reticle.y})`}>
            <circle r={26} />
            <line x1={-38} x2={-12} y1={0} y2={0} />
            <line x1={12} x2={38} y1={0} y2={0} />
            <line x1={0} x2={0} y1={-38} y2={-12} />
            <line x1={0} x2={0} y1={12} y2={38} />
            <circle r={3} className="dot" />
          </g>
        )}
        {shooter === 'gun' && <GunLayer />}
        {shooter === 'gun' && tutorialMessage && <foreignObject x={200} y={FIELD_H - 120} width={600} height={64} pointerEvents="none">
          {tutorialMessage}
        </foreignObject>}
        {shooter !== 'tap' && <AmmoLayer x={MUZZLE.x} y={MUZZLE.y - 5} shots={problem.shots} shotsLeft={shotsLeft} kind={slingMode ? 'ball' : 'cork'} />}
        {slingMode && (
          <SlingLayer
            pull={aim ? { dx: aim.x - aim.sx, dy: aim.y - aim.sy } : null}
            angleDeg={slingLaunch?.angleDeg ?? null}
            guideLength={settings.slingGuide}
            bounce={settings.slingBounce}
            flying={sf ? { x: sf.ball.x, y: sf.ball.y, trail: sf.trail } : null}
            loaded={!f && shotsLeft > 0 && active}
          />
        )}
        {aim && pullMode && (
          <>
            <circle cx={aim.sx} cy={aim.sy} r={18} className="pull-anchor" />
            <line x1={aim.sx} y1={aim.sy} x2={aim.x} y2={aim.y} className="pull-line" />
          </>
        )}
        {aim && (pullMode || aim.pointerType === 'touch') && <circle cx={aim.x} cy={aim.y} r={14} className="finger" />}
        {coachPlan && !f && (
          <PullCoach
            start={coachPlan.start}
            end={coachPlan.end}
            locked={!!aim?.locked}
            aiming={!!aim}
            holes={[{ ...coachPlan.target, r: coachPlan.r + 30 }]}
            view={{ x: view.x, y: 0, width: view.width, height: view.height }}
          />
        )}
      </svg>
    </div>
  );
}
