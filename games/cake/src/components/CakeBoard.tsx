import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import type { CakeDefinition, CakePieceModel, InteractionMode, Topping } from '../types/game'
import { toolImages } from '../data/assets'
import { describeCakeSlice, normalizeAngle, polarToCartesian } from '../utils/cakeGeometry'
import { CakePiece } from './CakePiece'
import { CakePieceLabels } from './CakePieceLabels'
import { CuttingGuide } from './CuttingGuide'
import { ToppingLayer } from './ToppingLayer'
import { FuriganaText } from './FuriganaText'

interface CakeBoardProps {
  pieces: CakePieceModel[]
  cake: CakeDefinition
  toppings: Topping[]
  cutToppingIds: string[]
  cutMarkAngles: number[]
  isTrayFull: boolean
  isCarryingPiece: boolean
  interactionMode: InteractionMode
  currentCuts: number
  dimOtherTutorialPieces?: boolean
  tutorialPieceDenominator?: number
  tutorialTrayOccupied?: boolean
  practiceAngles?: number[]
  practicePieces?: number[]
  quarterTutorial?: boolean
  showCuttingGuide?: boolean
  onCutCake: (cuts: number, cutAngles: number[]) => void
  onMovePieceToTray: (piece: CakePieceModel) => void
  onCarryPieceChange: (
    piece: CakePieceModel,
    position: { x: number; y: number } | null,
  ) => void
}

interface BoardPoint {
  x: number
  y: number
}

interface ToolCursorPosition {
  x: number
  y: number
}

const center = 120
const minimumSwipeLength = 42
const angleTolerance = 24
const centerTolerance = 76
const centerSnapRadius = 24
const edgeDistance = 44

const getLineAngleDistance = (left: number, right: number): number => {
  const difference = Math.abs(normalizeAngle(left) - normalizeAngle(right)) % 180
  return Math.min(difference, 180 - difference)
}

const getAngleDistance = (left: number, right: number): number => {
  const difference = Math.abs(normalizeAngle(left) - normalizeAngle(right))
  return Math.min(difference, 360 - difference)
}

const getSvgPoint = (event: PointerEvent, svg: SVGSVGElement): BoardPoint => {
  const bounds = svg.getBoundingClientRect()

  return {
    x: ((event.clientX - bounds.left) / bounds.width) * 240,
    y: ((event.clientY - bounds.top) / bounds.height) * 240,
  }
}

const getSwipeLength = (start: BoardPoint, end: BoardPoint): number =>
  Math.hypot(end.x - start.x, end.y - start.y)

const getSwipeAngle = (start: BoardPoint, end: BoardPoint): number =>
  normalizeAngle((Math.atan2(end.x - start.x, -(end.y - start.y)) * 180) / Math.PI)

const getMidpointDistanceFromCenter = (start: BoardPoint, end: BoardPoint): number => {
  const midpoint = {
    x: (start.x + end.x) / 2,
    y: (start.y + end.y) / 2,
  }

  return Math.hypot(midpoint.x - center, midpoint.y - center)
}

const getDistanceFromCenter = (point: BoardPoint): number => Math.hypot(point.x - center, point.y - center)

// Keep the hit area larger than the artwork without resizing the cake.
const cutRadius = 152
const inCutArea = (point: BoardPoint) => getDistanceFromCenter(point) <= cutRadius

const getAngleFromCenter = (point: BoardPoint): number =>
  normalizeAngle((Math.atan2(point.x - center, -(point.y - center)) * 180) / Math.PI)

const getGuideAngles = (cuts: number): number[] =>
  Array.from({ length: cuts }, (_, index) => (360 / cuts) * index)

const getNearestGuideAngle = (cuts: number, angle: number): number => {
  const guideAngles = getGuideAngles(cuts)

  return guideAngles.reduce((nearestAngle, guideAngle) =>
    getLineAngleDistance(angle, guideAngle) < getLineAngleDistance(angle, nearestAngle)
      ? guideAngle
      : nearestAngle,
  )
}

const getNearestRadialGuideAngle = (cuts: number, angle: number): number => {
  const guideAngles = getGuideAngles(cuts)

  return guideAngles.reduce((nearestAngle, guideAngle) =>
    getAngleDistance(angle, guideAngle) < getAngleDistance(angle, nearestAngle)
      ? guideAngle
      : nearestAngle,
  )
}

const isSwipeOnGuide = (cuts: number, start: BoardPoint, end: BoardPoint): boolean => {
  if (getSwipeLength(start, end) < minimumSwipeLength) {
    return false
  }

  // A radial cut can start or end near the centre, in either direction.
  const nearCenter = Math.min(getDistanceFromCenter(start), getDistanceFromCenter(end)) <= centerSnapRadius
  if (!nearCenter && getMidpointDistanceFromCenter(start, end) > centerTolerance) {
    return false
  }

  const swipeAngle = getSwipeAngle(start, end)
  const guideAngles = getGuideAngles(cuts)

  return guideAngles.some((guideAngle) => getLineAngleDistance(swipeAngle, guideAngle) <= angleTolerance)
}

const getCutAnglesFromSwipe = (cuts: number, start: BoardPoint, end: BoardPoint): number[] => {
  const startDistance = getDistanceFromCenter(start)
  const endDistance = getDistanceFromCenter(end)
  const midpointDistance = getMidpointDistanceFromCenter(start, end)
  const swipeAngle = getSwipeAngle(start, end)
  const isDiameterCut =
    startDistance > edgeDistance && endDistance > edgeDistance && midpointDistance <= centerTolerance

  if (isDiameterCut) {
    const guideAngle = getNearestGuideAngle(cuts, swipeAngle)
    return [guideAngle, guideAngle + 180]
  }

  const farPoint = startDistance >= endDistance ? start : end
  const radialAngle = getAngleFromCenter(farPoint)
  return [getNearestRadialGuideAngle(cuts, radialAngle)]
}

const pendingCutLineRadius = 104

const getPendingCutAngles = (pieces: CakePieceModel[]): number[] =>
  Array.from(new Set(pieces.flatMap((piece) => piece.pendingCutAngles)))

const isCutAngleInsideBoardPiece = (angle: number, pieces: CakePieceModel[]): boolean =>
  pieces.some((piece) => {
    if (piece.endAngle - piece.startAngle >= 359.999) {
      return true
    }

    const normalizedAngle = normalizeAngle(angle)
    const comparableAngle =
      piece.endAngle > 360 && normalizedAngle < piece.startAngle
        ? normalizedAngle + 360
        : normalizedAngle

    return comparableAngle > piece.startAngle + 0.001 && comparableAngle < piece.endAngle - 0.001
  })

export function CakeBoard({
  pieces,
  cake,
  toppings,
  cutToppingIds,
  cutMarkAngles,
  isTrayFull,
  isCarryingPiece,
  interactionMode,
  currentCuts,
  showCuttingGuide = true,
  practiceAngles, practicePieces,
  quarterTutorial = false,
  dimOtherTutorialPieces = false,
  tutorialPieceDenominator,
  tutorialTrayOccupied = false,
  onCutCake,
  onMovePieceToTray,
  onCarryPieceChange,
}: CakeBoardProps) {
  const [swipeStart, setSwipeStart] = useState<BoardPoint | null>(null)
  const [swipeEnd, setSwipeEnd] = useState<BoardPoint | null>(null)
  const cakeSvg = useRef<SVGSVGElement>(null)
  const cutPointer = useRef<number | null>(null)

  useEffect(() => {
    const cancel = () => {
      if (cutPointer.current === null) return
      cutPointer.current = null
      setSwipeStart(null)
      setSwipeEnd(null)
    }
    const finish = (event: globalThis.PointerEvent) => {
      if (event.pointerId === cutPointer.current) cancel()
    }
    const checkButtons = (event: globalThis.PointerEvent) => {
      if (event.buttons === 0) finish(event)
    }
    // Bubble after the SVG handler so a normal release can still commit a cut.
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    window.addEventListener('lostpointercapture', finish)
    window.addEventListener('pointermove', checkButtons, true)
    window.addEventListener('blur', cancel)
    document.addEventListener('visibilitychange', cancel)
    return () => {
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      window.removeEventListener('lostpointercapture', finish)
      window.removeEventListener('pointermove', checkButtons, true)
      window.removeEventListener('blur', cancel)
      document.removeEventListener('visibilitychange', cancel)
      cancel()
    }
  }, [interactionMode])

  const [cutNotice, setCutNotice] = useState('点線に沿って切ろう。小さいピースは外側から中心まででも切れます。')
  const [toolCursorPosition, setToolCursorPosition] = useState<ToolCursorPosition | null>(null)
  const shouldSuppressNextClick = useRef(false)
  const matchesPractice = (piece: CakePieceModel) => practicePieces
    ? practicePieces.some(d => piece.fraction.numerator * d === piece.fraction.denominator)
    : tutorialPieceDenominator === undefined || piece.fraction.numerator * tutorialPieceDenominator === piece.fraction.denominator
  const hiddenPracticeAngles = practiceAngles && Array.from({ length: currentCuts }, (_, i) => i * 360 / currentCuts)
    .filter(a => !practiceAngles.includes(a) || cutMarkAngles.includes(a))
  const pendingCutAngles = getPendingCutAngles(pieces)

  const handleSurfacePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.pointerType === 'touch' ||
      (interactionMode === 'cut' && (!cakeSvg.current || !inCutArea(getSvgPoint(event, cakeSvg.current))))) {
      setToolCursorPosition(null)
      return
    }

    const bounds = event.currentTarget.getBoundingClientRect()
    setToolCursorPosition({
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    })
  }

  const handlePointerDown = (event: PointerEvent<SVGSVGElement>): void => {
    if (interactionMode !== 'cut' || !event.isPrimary || event.button !== 0) {
      return
    }

    const point = getSvgPoint(event, event.currentTarget)
    if (!inCutArea(point)) return
    event.currentTarget.setPointerCapture(event.pointerId)
    cutPointer.current = event.pointerId
    setSwipeStart(point)
    setSwipeEnd(point)
  }

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>): void => {
    if (interactionMode !== 'cut') {
      return
    }

    if (cutPointer.current !== event.pointerId || swipeStart === null) {
      return
    }

    setSwipeEnd(getSvgPoint(event, event.currentTarget))
  }

  const handlePointerUp = (event: PointerEvent<SVGSVGElement>): void => {
    if (cutPointer.current !== event.pointerId) return
    cutPointer.current = null
    setSwipeStart(null)
    setSwipeEnd(null)
    if (interactionMode !== 'cut' || swipeStart === null) return

    const end = getSvgPoint(event, event.currentTarget)
    const swipeLength = getSwipeLength(swipeStart, end)

    if (swipeLength < minimumSwipeLength) {
      return
    }

    shouldSuppressNextClick.current = true
    window.setTimeout(() => {
      shouldSuppressNextClick.current = false
    }, 0)

    if (isSwipeOnGuide(currentCuts, swipeStart, end)) {
      const swipeAngles = getCutAnglesFromSwipe(currentCuts, swipeStart, end)
      if (practiceAngles && swipeAngles.some(a => !practiceAngles.includes(normalizeAngle(a)))) {
        setCutNotice('点線に沿って、外側から中心まで切ろう。')
        return
      }
      if (quarterTutorial && (swipeAngles.length !== 1 || ![0, 90].includes(normalizeAngle(swipeAngles[0])))) {
        setCutNotice('外側から中心まで切ろう。')
        return
      }
      const validCutAngles = swipeAngles.filter((angle) =>
        isCutAngleInsideBoardPiece(angle, pieces),
      )

      if (validCutAngles.length === 0) {
        setCutNotice('そこにはケーキがありません。')
        return
      }

      onCutCake(currentCuts, validCutAngles)
      return
    }

    setCutNotice('点線に沿って切ってみよう。4分の1などは外側から中心までの短いカットでも作れます。')
  }

  const handleClickCapture = (event: MouseEvent<SVGSVGElement>): void => {
    if (!shouldSuppressNextClick.current) {
      return
    }

    shouldSuppressNextClick.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <section className="cake-board" aria-label="ケーキを切る場所">
      <div
        className={toolCursorPosition ? 'cake-board__surface has-tool-cursor' : 'cake-board__surface'}
        onPointerMove={handleSurfacePointerMove}
        onPointerLeave={() => setToolCursorPosition(null)}
      >
        <svg
          ref={cakeSvg}
          viewBox="0 0 240 240"
          className="cake-svg"
          style={{ overflow: interactionMode === 'cut' ? 'visible' : undefined }}
          role="img"
          aria-label="丸いケーキ"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onClickCapture={handleClickCapture}
        >
          <defs>
            <pattern
              id={`cake-image-${cake.id}`}
              patternUnits="userSpaceOnUse"
              width="240"
              height="240"
            >
              <image href={cake.imageUrl} x="0" y="0" width="240" height="240" />
            </pattern>
          </defs>
          {interactionMode === 'cut' && (
            <circle cx={center} cy={center} r={cutRadius} fill="transparent" aria-hidden="true" />
          )}
          {pieces.map((piece) => (
            <CakePiece
              key={piece.id}
              piece={piece}
              imageFill={`url(#cake-image-${cake.id})`}
              isTrayFull={isTrayFull}
              canMove={interactionMode === 'move' && !tutorialTrayOccupied && matchesPractice(piece)}
              onMoveToTray={onMovePieceToTray}
              onCarryPieceChange={onCarryPieceChange}
            />
          ))}
          <ToppingLayer toppings={toppings} cutToppingIds={cutToppingIds} pieces={pieces} />
          {cutMarkAngles.map((angle) => {
            const point = polarToCartesian(center, center, pendingCutLineRadius, angle)

            return (
              <g key={angle} className="cut-mark">
                <line
                  x1={center}
                  y1={center}
                  x2={point.x}
                  y2={point.y}
                  className="cut-mark-line cut-mark-line--halo"
                />
                <line
                  x1={center}
                  y1={center}
                  x2={point.x}
                  y2={point.y}
                  className="cut-mark-line"
                />
              </g>
            )
          })}
          {pendingCutAngles.map((angle) => {
            const point = polarToCartesian(center, center, pendingCutLineRadius, angle)

            return (
              <g key={angle} className="pending-cut">
                <line
                  x1={center}
                  y1={center}
                  x2={point.x}
                  y2={point.y}
                  className="pending-cut-line pending-cut-line--halo"
                />
                <line
                  x1={center}
                  y1={center}
                  x2={point.x}
                  y2={point.y}
                  className="pending-cut-line"
                />
                <circle cx={point.x} cy={point.y} r="5.5" className="pending-cut-dot" />
                <circle cx={center} cy={center} r="4.5" className="pending-cut-dot" />
              </g>
            )
          })}
          {interactionMode === 'cut' && showCuttingGuide ? (
            <CuttingGuide cuts={currentCuts} color={cake.guideColor} hiddenAngles={hiddenPracticeAngles ?? (quarterTutorial ? [...pendingCutAngles, ...cutMarkAngles, 180, 270] : pendingCutAngles)} />
          ) : null}
          <CakePieceLabels pieces={pieces} />
{dimOtherTutorialPieces && pieces.filter(piece => !matchesPractice(piece)).map(piece => {
const middle = ((piece.startAngle + piece.endAngle) / 2 - 90) * Math.PI / 180
return <path key={"dim-" + piece.id} d={describeCakeSlice(120,120,108,piece.startAngle,piece.endAngle)} transform={"translate(" + (4*Math.cos(middle)) + " " + (4*Math.sin(middle)) + ")"} fill="rgba(45,36,32,0.48)" pointerEvents="none" aria-hidden="true" />
})}
          {swipeStart !== null && swipeEnd !== null ? (
            <line
              x1={swipeStart.x}
              y1={swipeStart.y}
              x2={swipeEnd.x}
              y2={swipeEnd.y}
              style={{ clipPath: `circle(${cutRadius}px at ${center}px ${center}px) view-box` }}
              className="cut-swipe"
            />
          ) : null}
          {interactionMode === 'cut' && showCuttingGuide && pieces.length > 0 ? (
            <circle cx="120" cy="120" r="2.5" className="cake-center-guide" style={{ fill: cake.guideColor }} pointerEvents="none" aria-hidden="true" />
          ) : null}
        </svg>
        {toolCursorPosition !== null && !isCarryingPiece ? (
          <img
            className={`tool-cursor tool-cursor--${interactionMode}`}
            src={toolImages[interactionMode]}
            alt=""
            aria-hidden="true"
            style={{ left: toolCursorPosition.x, top: toolCursorPosition.y }}
          />
        ) : null}
      </div>
      <p className="cake-board__notice">
        <FuriganaText text={cutNotice} />
      </p>
    </section>
  )
}
