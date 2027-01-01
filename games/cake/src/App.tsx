import { getCakeFeedback } from './utils/cakeFeedback'
import { pieceSizeInstruction } from './utils/pieceSizeRule'
import { canDropOnTray } from './utils/trayDrop'
import { drawMasterOrder } from './data/masterOrders'
import { getUnlockedStageIndex, stageOrderVersion } from './utils/stageProgress'
import { getToppingFeedback } from './data/toppingFeedback'
import { gameStorage, isAdminMode, switchGameMode } from './admin'
import { evaluateOrder } from './utils/orderEvaluation'
import { createToppingLayout, drawToppingOrder } from './data/toppingChallenge'
import { getResearch } from './research/recorder'
import { LogExport } from './components/LogExport'
import { useSoundEffects } from './hooks/useSoundEffects'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CakeBoard } from './components/CakeBoard'
import { CakeSelector } from './components/CakeSelector'
import { CustomerQueue } from './components/CustomerQueue'
import { GameControls } from './components/GameControls'
import { GuidedTutorial, type GuidedTutorialStep } from './components/GuidedTutorial'
import { HelpMenu, type HelpView } from './components/HelpMenu'
import { FuriganaText } from './components/FuriganaText'
import { OrderBubble } from './components/OrderBubble'
import { ResultMessage } from './components/ResultMessage'
import { Tray } from './components/Tray'
import { TrophyShelf } from './components/TrophyShelf'
import { CakePiecePreview } from './components/CakePiecePreview'
import {
  ChapterResultModal,
  StageResultModal,
  StageSelectScreen,
  TitleScreen,
} from './components/StageFlowScreens'
import {
  cakes,
  getCakeById,
  getCakeToppings,
  getToppingLayoutCount,
} from './data/cakes'
import { orders } from './data/orders'
import { stages } from './data/stages'
import { trophies } from './data/trophies'
import { audioAssets, toolImages } from './data/assets'
import type {
  CakeKind,
  CakePieceModel,
  GameScreen,
  InteractionMode,
  Order,
  ResultState,
  StageResultSummary,
  TrophyDefinition,
  TrophyProgress,
} from './types/game'
import { createWholeCakePiece, cutCakePieces, normalizeAngle } from './utils/cakeGeometry'
import { PLATFORM_URL } from './utils/platform'
import {
  addFractions,
  areFractionsEqual,
  compareFractions,
  formatFraction,
} from './utils/fraction'
import './styles/global.css'
import './styles/game.css'
import './styles/workbench.css'

const maxTrayPieces = 3
const visibleCustomerCount = 5
const getStageOrders = (stageId: string): Order[] => {
  const stage = stages.find((currentStage) => currentStage.id === stageId) ?? stages[0]

  return orders.filter((order) => stage.orderIds.includes(order.id))
}
const initialStage = stages[0]
const initialStageOrders = getStageOrders(initialStage.id)
const initialCake = getCakeById('shortcake')

const idleResult: ResultState = {
  kind: 'idle',
  title: '',
  detail: '',
}

const baseReward = 300
const toppingBonusReward = 120
const compactPieceBonusReward = 80
const recipeBonusReward = 180
const defaultCuts = 12
const practices: Record<string, { order: string; cuts: number; angles: number[]; requiredAngles?: number[]; pieces: number[]; goal: string; move: string }> = {
  'topping-orders': { order: 'topping-banana-cream', cuts: 3, angles: [0, 120, 240], requiredAngles: [120, 240], pieces: [3],
    goal: '1/3 にバナナとクリームを1つずつ！', move: 'バナナとクリームの1/3を運ぼう' },
  'mixed-recipes': { order: 'third-sixth-half', cuts: 6, angles: [0, 120, 180], pieces: [3, 6],
    goal: '1/3 と 1/6 を合わせて、1/2 にしよう。', move: '1/3 と 1/6 を運ぼう' },
  'piece-count-challenge': { order: 'piece-count-three-quarters-three', cuts: 4, angles: [0, 90, 180, 270], pieces: [4, 4, 4],
    goal: '3/4 を 3ピースで作ろう。', move: '1/4 を3つ運ぼう' },
}
const tutorialStorageKey = 'fraction-cake-guided-tutorial-seen-v3'
const stageServesStorageKey = 'cake-game:stage-serves'
const completedStagesStorageKey = 'cake-game:completed-stages'
const maxUnlockedStageStorageKey = 'cake-game:max-unlocked-stage'
const unlockedCakeIdsStorageKey = 'cake-game:unlocked-cakes'

const shouldShowTutorial = (): boolean => {
  try {
    return gameStorage.getItem(tutorialStorageKey) !== 'true'
  } catch {
    return true
  }
}

const readCompletedStageIds = (): string[] => {
  try {
    const storedValue = gameStorage.getItem(completedStagesStorageKey)
    const parsedValue: unknown = storedValue === null ? [] : JSON.parse(storedValue)

    return Array.isArray(parsedValue)
      ? parsedValue.filter((stageId): stageId is string => typeof stageId === 'string')
      : []
  } catch {
    return []
  }
}

const readStageServes = (): Record<string, number> => {
  try {
    const parsed: unknown = JSON.parse(gameStorage.getItem(stageServesStorageKey) ?? '{}')
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(stages.map((stage) => {
      const count = (parsed as Record<string, unknown>)[stage.id]
      return [stage.id, typeof count === 'number' && Number.isInteger(count) && count >= 0
        ? Math.min(count, stage.targetServes) : 0]
    }))
  } catch {
    return {}
  }
}

const readMaxUnlockedStage = (): number => {
  try {
    const storedValue = Number(gameStorage.getItem(maxUnlockedStageStorageKey))

    return getUnlockedStageIndex(stages, storedValue, readCompletedStageIds(), gameStorage.getItem('cake-game:stage-order-version'))
  } catch {
    return 0
  }
}

const readUnlockedCakeIds = (): CakeKind[] => {
  try {
    const storedValue = gameStorage.getItem(unlockedCakeIdsStorageKey)
    const parsedValue: unknown = storedValue === null ? ['shortcake'] : JSON.parse(storedValue)

    if (!Array.isArray(parsedValue)) {
      return ['shortcake']
    }

    return parsedValue.reduce<CakeKind[]>((cakeIds, cakeId) => {
      if (!cakes.some((cake) => cake.id === cakeId) || cakeIds.includes(cakeId as CakeKind)) {
        return cakeIds
      }

      return [...cakeIds, cakeId as CakeKind]
    }, ['shortcake'])
  } catch {
    return ['shortcake']
  }
}

interface DifficultyRange {
  min: number
  max: number
}

interface CarriedPieceState {
  overTray: boolean
  piece: CakePieceModel
  x: number
  y: number
}

interface TrophyToast {
  id: string
  trophy: TrophyDefinition
}

type SavedBoards = Partial<Record<CakeKind, { pieces: CakePieceModel[]; marks: number[] }>>

interface TutorialSnapshot {
  otherBoards: SavedBoards
  activeStageIndex: number
  stageServedCount: number
  activeOrderId: string
  activeCakeId: CakeKind
  unlockedCakeIds: CakeKind[]
  currentCuts: number
  interactionMode: InteractionMode
  toppingLayoutIndex: number
  cutBatch: number
  boardPieces: CakePieceModel[]
  selectedPieces: CakePieceModel[]
  cutMarkAngles: number[]
  carriedPiece: CarriedPieceState | null
  result: ResultState
  currentCutDenominators: number[]
  stageCompletion: boolean
}

const getVisibleQueueOrders = (stageOrders: Order[], activeOrder: Order): Order[] => {
  const activeIndex = stageOrders.findIndex((order) => order.id === activeOrder.id)
  const startIndex = activeIndex === -1 ? 0 : activeIndex

  return Array.from(
    { length: Math.min(visibleCustomerCount, stageOrders.length) },
    (_, index) => stageOrders[(startIndex + index) % stageOrders.length],
  )
}

const getCutAngleKey = (angle: number): string => normalizeAngle(angle).toFixed(3)

const mergeCutMarkAngles = (currentAngles: number[], nextAngles: number[]): number[] => {
  const angleMap = new Map<string, number>()

  ;[...currentAngles, ...nextAngles].forEach((angle) => {
    const normalizedAngle = normalizeAngle(angle)
    angleMap.set(getCutAngleKey(normalizedAngle), normalizedAngle)
  })

  return Array.from(angleMap.values()).sort((left, right) => left - right)
}

const getDifficultyRange = (servedCount: number, comboCount: number): DifficultyRange => {
  if (comboCount >= 5) {
    return { min: 4, max: 4 }
  }

  if (comboCount >= 3) {
    return { min: 3, max: 4 }
  }

  if (servedCount < 2) {
    return { min: 1, max: 1 }
  }

  if (servedCount < 5) {
    return { min: 1, max: 2 }
  }

  if (servedCount < 8) {
    return { min: 2, max: 3 }
  }

  return { min: 3, max: 4 }
}

const getOrderPool = (
  stageOrders: Order[],
  unlockedCakeIds: CakeKind[],
  servedCount: number,
  comboCount: number,
): Order[] => {
  const difficultyRange = getDifficultyRange(servedCount, comboCount)

  return stageOrders.filter(
    (order) =>
      unlockedCakeIds.includes(order.cakeKind) &&
      order.difficulty >= difficultyRange.min &&
      order.difficulty <= difficultyRange.max,
  )
}

const selectNextOrderId = (
  stageOrders: Order[],
  unlockedCakeIds: CakeKind[],
  servedCount: number,
  comboCount: number,
  blockedOrderId?: string,
  blockedCustomerName?: Order['customerName'],
): string => {
  const pool = getOrderPool(stageOrders, unlockedCakeIds, servedCount, comboCount)
  const unlockedFallbackPool = stageOrders.filter((order) => unlockedCakeIds.includes(order.cakeKind))
  const basePool = pool.length > 0 ? pool : unlockedFallbackPool

  if (basePool.length === 0) {
    return initialStageOrders[0].id
  }

  const customerChangedPool = blockedCustomerName === undefined
    ? basePool
    : basePool.filter((order) => order.customerName !== blockedCustomerName)
  const availablePool = customerChangedPool.length > 0 ? customerChangedPool : basePool
  let offset = 0

  while (offset < availablePool.length) {
    const order = availablePool[(servedCount + comboCount + offset) % availablePool.length]

    if (availablePool.length === 1 || order.id !== blockedOrderId) {
      return order.id
    }

    offset += 1
  }

  return availablePool[0].id
}

const formatRecipe = (recipePieces: Order['recipePieces']): string =>
  recipePieces?.map((fraction) => formatFraction(fraction)).join(' + ') ?? ''

const matchesRecipe = (pieces: CakePieceModel[], recipePieces: Order['recipePieces']): boolean => {
  if (recipePieces === undefined || pieces.length !== recipePieces.length) {
    return false
  }

  const pieceFractions = pieces.map((piece) => formatFraction(piece.fraction)).sort()
  const recipeFractions = recipePieces.map((fraction) => formatFraction(fraction)).sort()

  return pieceFractions.every((fraction, index) => fraction === recipeFractions[index])
}

const getNextToppingLayoutIndex = (cakeId: CakeKind, currentIndex: number): number => {
  const layoutCount = getToppingLayoutCount(cakeId)

  if (layoutCount <= 1) {
    return 0
  }

  return (currentIndex + 1 + Math.floor(Math.random() * (layoutCount - 1))) % layoutCount
}

const addUniqueValue = <Value extends string | number>(values: Value[], value: Value): Value[] =>
  values.includes(value) ? values : [...values, value]

const getPieceCombinationKey = (pieces: CakePieceModel[]): string =>
  pieces.map((piece) => formatFraction(piece.fraction)).sort().join('+')

const getUnlockedTrophyIds = (progress: TrophyProgress): string[] =>
  trophies
    .filter((trophy) => progress[trophy.metric] >= trophy.target)
    .map((trophy) => trophy.id)

const getStageCakeIds = (stageIndex: number, purchasedCakeIds: CakeKind[]): CakeKind[] =>
  stageIndex < 3 ? ['shortcake'] : purchasedCakeIds

const getStageCakes = (stageIndex: number): typeof cakes =>
  stageIndex < 3 ? cakes.filter((cake) => cake.id === 'shortcake') : cakes

function App() {
  const [logExportOpen, setLogExportOpen] = useState(false)
  useEffect(() => {
    const openSettings = (event: KeyboardEvent) => {
      if (!event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey
        || event.code !== 'KeyS' || event.repeat || event.isComposing) return
      event.preventDefault()
      if (isAdminMode) switchGameMode()
      else setLogExportOpen(true)
    }
    // The game runs in a same-origin design iframe. Listen on its parent too
    // so the shortcut works after clicking the surrounding page margin.
    const targets: Window[] = [window]
    try {
      if (window.parent !== window && window.parent.location.origin === window.location.origin) {
        targets.push(window.parent)
      }
    } catch { /* A cross-origin embed cannot expose its parent window. */ }
    targets.forEach(target => target.addEventListener('keydown', openSettings))
    return () => targets.forEach(target => target.removeEventListener('keydown', openSettings))
  }, [])
  const [screen, setScreen] = useState<GameScreen>(isAdminMode ? 'stageSelect' : 'title')
  const [practicing, setPracticing] = useState(false)
  const [helpView, setHelpView] = useState<HelpView | null>(null)
  const [isTrophyListOpen, setIsTrophyListOpen] = useState(false)
  const [tutorialDenominator, setTutorialDenominator] = useState<2 | 4>(2)
  const [guidedTutorialStep, setGuidedTutorialStep] = useState<GuidedTutorialStep | null>(null)
  const [activeStageIndex, setActiveStageIndex] = useState(0)
  const [stageServedCount, setStageServedCount] = useState(0)
  const [stageServes, setStageServes] = useState<Record<string, number>>(readStageServes)
  const [servedCount, setServedCount] = useState(0)
  const [activeOrderId, setActiveOrderId] = useState(initialStageOrders[0].id)
  const [activeCakeId, setActiveCakeId] = useState<CakeKind>('shortcake')
  const [unlockedCakeIds, setUnlockedCakeIds] = useState<CakeKind[]>(() => isAdminMode ? ['shortcake', 'chocolate'] : readUnlockedCakeIds())
  const [currentCuts, setCurrentCuts] = useState(defaultCuts)
  const [interactionMode, setInteractionMode] = useState<InteractionMode>('cut')
  const [toppingLayoutIndex, setToppingLayoutIndex] = useState(0)
  const [cutBatch, setCutBatch] = useState(0)
  const [boardPieces, setBoardPieces] = useState<CakePieceModel[]>([
    createWholeCakePiece(initialCake),
  ])
  const [selectedPieces, setSelectedPieces] = useState<CakePieceModel[]>([])
  const [cutMarkAngles, setCutMarkAngles] = useState<number[]>([])
  const [carriedPiece, setCarriedPiece] = useState<CarriedPieceState | null>(null)
  const [result, setResult] = useState<ResultState>(idleResult)
  const [money, setMoney] = useState(0)
  const [combo, setCombo] = useState(0)
  const [bestCombo, setBestCombo] = useState(0)
  const [totalEarned, setTotalEarned] = useState(0)
  const [stageEarned, setStageEarned] = useState(0)
  const [stageBestCombo, setStageBestCombo] = useState(0)
  const [highestUnlockedCakeCount, setHighestUnlockedCakeCount] = useState(() => readUnlockedCakeIds().length)
  const [cleanServes, setCleanServes] = useState(0)
  const [recipeServes, setRecipeServes] = useState(0)
  const [twelfthPieceServes, setTwelfthPieceServes] = useState(0)
  const [allToppingsCutServes, setAllToppingsCutServes] = useState(0)
  const [halfRecipeSignatures, setHalfRecipeSignatures] = useState<string[]>([])
  const [threeQuarterRecipeSignatures, setThreeQuarterRecipeSignatures] = useState<string[]>([])
  const [threePieceServes, setThreePieceServes] = useState(0)
  const [servedFractionKeys, setServedFractionKeys] = useState<string[]>([])
  const [usedCutDenominators, setUsedCutDenominators] = useState<number[]>([])
  const [currentCutDenominators, setCurrentCutDenominators] = useState<number[]>([])
  const [trophyToasts, setTrophyToasts] = useState<TrophyToast[]>([])
  const [completedStageIds, setCompletedStageIds] = useState<string[]>(readCompletedStageIds)
  const [maxUnlockedStage, setMaxUnlockedStage] = useState(() => isAdminMode ? stages.length - 1 : readMaxUnlockedStage())
  const [stageResultSummary, setStageResultSummary] = useState<StageResultSummary | null>(null)
  const [isSoundEnabled, setIsSoundEnabled] = useState(false)
  const playSound = useSoundEffects(isSoundEnabled)
  const stageCompletionRef = useRef(false)
  const tutorialSnapshotRef = useRef<TutorialSnapshot | null>(null)
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null)
  const seenStageOrders = useRef<string[]>([])
  const otherBoards = useRef<SavedBoards>({})

  const activeStage = stages[activeStageIndex] ?? stages[0]
  const stageOrders = useMemo(() => getStageOrders(activeStage.id), [activeStage.id])
  const activeCake = getCakeById(activeCakeId)
  const practice = practicing ? practices[activeStage.id] : undefined
  const tutorialExampleOrder = guidedTutorialStep === null
    ? undefined
    : orders.find((order) => order.id === (practice?.order ?? (tutorialDenominator === 2 ? 'half' : 'one-quarter')))
  const baseOrder = tutorialExampleOrder ?? stageOrders.find((order) => order.id === activeOrderId) ?? stageOrders[0]
  const activeOrder = useMemo(() => baseOrder.toppingRequest && activeStage.id === 'topping-orders'
    ? { ...baseOrder, toppingRequest: { ...baseOrder.toppingRequest, requireIntact: false } }
    : baseOrder, [baseOrder, activeStage.id])
  const activeToppings = useMemo(
    () => practice?.order === 'topping-banana-cream'
      ? (['strawberry', 'banana', 'banana', 'cream', 'cream', 'strawberry'] as const).map((kind, index) => ({
          ...initialCake.toppings.find(t => t.kind === kind)!,
          id: 'practice-' + index,
          angle: 30 + index * 60,
        }))
      : guidedTutorialStep !== null
      ? activeCake.toppings.map((topping, index) => ({ ...topping, angle: (practice ? [225, 315, 45] : [45, 135, 225])[index] ?? 315 }))
      : activeOrder.toppingRequest ? createToppingLayout(activeOrder, toppingLayoutIndex) : getCakeToppings(activeCake, toppingLayoutIndex),
    [activeOrder, activeCake, toppingLayoutIndex, guidedTutorialStep, practice],
  )
  const stageAvailableCakeIds = useMemo(() => {
    const stageCakeIds = getStageCakeIds(activeStageIndex, unlockedCakeIds)

    return activeStage.requiredUnlockedCakeId === undefined
      ? stageCakeIds
      : addUniqueValue(stageCakeIds, activeStage.requiredUnlockedCakeId)
  }, [activeStage.requiredUnlockedCakeId, activeStageIndex, unlockedCakeIds])
  const visibleCakes = useMemo(() => getStageCakes(activeStageIndex), [activeStageIndex])
  const visibleQueueOrders = useMemo(
    () => tutorialExampleOrder === undefined ? getVisibleQueueOrders(stageOrders, activeOrder) : [tutorialExampleOrder],
    [activeOrder, stageOrders, tutorialExampleOrder],
  )
  const trophyProgress: TrophyProgress = {
    servedCount,
    bestCombo,
    totalEarned,
    cleanServes,
    recipeServes,
    unlockedCakeCount: highestUnlockedCakeCount,
    twelfthPieceServes,
    allToppingsCutServes,
    halfRecipeVariations: halfRecipeSignatures.length,
    threeQuarterRecipeVariations: threeQuarterRecipeSignatures.length,
    threePieceServes,
    distinctFractionsServed: servedFractionKeys.length,
    distinctCutDenominators: usedCutDenominators.length,
  }
  const unlockedTrophyIds = getUnlockedTrophyIds(trophyProgress)

  useEffect(() => { getResearch().snapshot('combo_state', { current: combo, best: bestCombo }) }, [combo, bestCombo])

  const researchProgress = JSON.stringify(trophyProgress)
  useEffect(() => {
    const research = getResearch()
    research.trophies(JSON.parse(researchProgress) as TrophyProgress, trophies)
  }, [researchProgress])

  useEffect(() => {
    const research = getResearch()
    const sync = () => {
      research.setRunning(screen === 'playing' && !practicing && guidedTutorialStep === null && !document.hidden && !logExportOpen && result.kind === 'idle',
        document.hidden ? 'hidden' : logExportOpen ? 'export_dialog' : guidedTutorialStep !== null ? 'tutorial' : result.kind !== 'idle' ? 'feedback' : screen)
      if (screen === 'playing' && !practicing && guidedTutorialStep === null && result.kind === 'idle') research.ensureOrder(activeOrder)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pageshow', sync)
    return () => { document.removeEventListener('visibilitychange', sync); window.removeEventListener('pageshow', sync) }
  }, [screen, practicing, guidedTutorialStep, activeOrder, logExportOpen, result.kind])

  useEffect(() => {
    const research = getResearch()
    research.snapshot('progress_baseline', { completedStages: readCompletedStageIds(), stageServes: readStageServes() })
    const interval = window.setInterval(() => research.save(), 5000)
    const exit = () => { research.setRunning(false, 'pagehide'); research.event('pagehide') }
    const resume = () => research.event('pageshow')
    window.addEventListener('pagehide', exit)
    window.addEventListener('pageshow', resume)
    return () => { clearInterval(interval); window.removeEventListener('pagehide', exit); window.removeEventListener('pageshow', resume); research.save() }
  }, [])

  useEffect(() => {
    try {
      gameStorage.setItem(stageServesStorageKey, JSON.stringify(stageServes))
    } catch {
      // Keep session progress even when browser storage is unavailable.
    }
  }, [stageServes])

  useEffect(() => {
    try {
      gameStorage.setItem(completedStagesStorageKey, JSON.stringify(completedStageIds))
    } catch {
      // Progress remains available for this session when browser storage is unavailable.
    }
  }, [completedStageIds])

  useEffect(() => {
    try {
      gameStorage.setItem(maxUnlockedStageStorageKey, String(maxUnlockedStage))
      gameStorage.setItem('cake-game:stage-order-version', stageOrderVersion)
    } catch {
      // Progress remains available for this session when browser storage is unavailable.
    }
  }, [maxUnlockedStage])

  useEffect(() => {
    try {
      gameStorage.setItem(unlockedCakeIdsStorageKey, JSON.stringify(unlockedCakeIds))
    } catch {
      // Cake unlocks remain available for this session when browser storage is unavailable.
    }
  }, [unlockedCakeIds])

  useEffect(() => {
    const audio = bgmAudioRef.current

    if (audio === null) {
      return
    }

    audio.volume = 0.32

    if (!isSoundEnabled) {
      audio.pause()
      return
    }

    const playPromise = audio.play()

    if (playPromise !== undefined) {
      playPromise.catch(() => {
        setIsSoundEnabled(false)
      })
    }
  }, [isSoundEnabled])

  useEffect(() => {
    const updateViewportBottom = (): void => {
      const visualViewport = window.visualViewport
      const viewportBottom = visualViewport == null
        ? window.innerHeight
        : visualViewport.offsetTop + visualViewport.height

      document.documentElement.style.setProperty('--app-viewport-bottom', `${viewportBottom}px`)
    }

    updateViewportBottom()
    window.addEventListener('resize', updateViewportBottom)
    window.visualViewport?.addEventListener('resize', updateViewportBottom)
    window.visualViewport?.addEventListener('scroll', updateViewportBottom)

    return () => {
      window.removeEventListener('resize', updateViewportBottom)
      window.visualViewport?.removeEventListener('resize', updateViewportBottom)
      window.visualViewport?.removeEventListener('scroll', updateViewportBottom)
    }
  }, [])

  const showTrophyToasts = (unlockedTrophies: TrophyDefinition[]): void => {
    if (unlockedTrophies.length === 0) {
      return
    }

    playSound('trophy')
    const unlockedAt = Date.now()

    setTrophyToasts((currentToasts) => [
      ...currentToasts,
      ...unlockedTrophies.map((trophy) => ({
        id: `${unlockedAt}-${trophy.id}`,
        trophy,
      })),
    ])

    unlockedTrophies.forEach((trophy, index) => {
      const toastId = `${unlockedAt}-${trophy.id}`

      window.setTimeout(() => {
        setTrophyToasts((currentToasts) =>
          currentToasts.filter((toast) => toast.id !== toastId),
        )
      }, 4600 + index * 180)
    })
  }

  const rememberTutorialCompletion = (): void => {
    try {
      gameStorage.setItem(tutorialStorageKey, 'true')
    } catch {
      // The tutorial still closes when browser storage is unavailable.
    }
  }

  const skipGuidedTutorial = (): void => {
    if (practice) return closePractice(false)
    const tutorialSnapshot = tutorialSnapshotRef.current
    getResearch().tutorialEnd(guidedTutorialStep === 'intro' ? 'later' : 'skip', tutorialSnapshot === null)

    if (tutorialSnapshot !== null) {
      restoreTutorialSnapshot(tutorialSnapshot)
    } else {
      setCurrentCuts(defaultCuts)
    }
    setGuidedTutorialStep(null)
    rememberTutorialCompletion()
  }

  const openGuidedTutorial = (): void => {
    if (screen !== 'playing') {
      return
    }

    getResearch().tutorialStart()
    tutorialSnapshotRef.current = {
      otherBoards: { ...otherBoards.current },
      activeStageIndex,
      stageServedCount,
      activeOrderId,
      activeCakeId,
      unlockedCakeIds,
      currentCuts,
      interactionMode,
      toppingLayoutIndex,
      cutBatch,
      boardPieces,
      selectedPieces,
      cutMarkAngles,
      carriedPiece,
      result,
      currentCutDenominators,
      stageCompletion: stageCompletionRef.current,
    }
    setActiveCakeId('shortcake')
    setCurrentCuts(2)
    setInteractionMode('cut')
    setToppingLayoutIndex(0)
    setCutBatch(0)
    setBoardPieces([createWholeCakePiece(initialCake)])
    setSelectedPieces([])
    setCutMarkAngles([])
    setCarriedPiece(null)
    setCurrentCutDenominators([])
    setTutorialDenominator(2)
    setGuidedTutorialStep('intro')
    setResult(idleResult)
  }

  const cutToppingIds = useMemo(
    () =>
      Array.from(
        new Set([...boardPieces, ...selectedPieces].flatMap((piece) => piece.cutToppingIds)),
      ),
    [boardPieces, selectedPieces],
  )
  const total = addFractions(selectedPieces.map((piece) => piece.fraction))
  const evaluation = evaluateOrder(activeOrder, selectedPieces, activeCake.id)
  const canServeCurrentTray = evaluation.correct
  const isFinalStage = activeStageIndex === stages.length - 1
  const stageProgressValue = completedStageIds.includes(activeStage.id)
    ? activeStage.targetServes : stageServedCount
  const stageProgressTarget = activeStage.targetServes
  const stageProgressRatio = Math.min(stageProgressValue / stageProgressTarget, 1)
  const goalCakeId = stages[activeStageIndex + 1]?.requiredUnlockedCakeId
  const needsCakeUnlock = goalCakeId !== undefined && !stageAvailableCakeIds.includes(goalCakeId)
  const isStageGoalComplete = stageProgressValue >= stageProgressTarget && !needsCakeUnlock
  const showCakeSelector = tutorialExampleOrder === undefined && (
    activeOrder.items !== undefined || new Set(stageOrders.map((order) => order.cakeKind)).size > 1 ||
    (goalCakeId !== undefined && activeStage.requiredUnlockedCakeId === undefined)
  )

  const resetBoardState = (cakeId: CakeKind): void => {
    otherBoards.current = {}
    const cake = getCakeById(cakeId)

    setSelectedPieces([])
    setBoardPieces([createWholeCakePiece(cake)])
    setCutMarkAngles([])
    setCurrentCutDenominators([])
    setCarriedPiece(null)
    setInteractionMode('cut')
  }

  const chooseNextOrderId = (...args: Parameters<typeof selectNextOrderId>): string => {
    const [candidates] = args
    if (candidates.some(order => order.items) && candidates.some(order => order.toppingRequest) && guidedTutorialStep === null) {
      return drawMasterOrder(candidates, seenStageOrders.current, args[4])
    }
    if (candidates.every(order => order.toppingRequest || order.pieceSizeRule) && guidedTutorialStep === null) {
      return drawToppingOrder(candidates.map(order => order.id), seenStageOrders.current)
    }
    return selectNextOrderId(...args)
  }

  const openPractice = () => {
    setHelpView(null)
    openGuidedTutorial()
    setGuidedTutorialStep('order')
    setPracticing(true)
  }

  const closePractice = (completed: boolean) => {
    getResearch().tutorialEnd(completed ? 'complete' : 'skip', false)
    if (tutorialSnapshotRef.current) restoreTutorialSnapshot(tutorialSnapshotRef.current)
    else resetBoardState('shortcake')
    setGuidedTutorialStep(null)
    setPracticing(false)
    try {
      gameStorage.setItem('cake-game:practice-' + activeStage.id, 'true')
    } catch { /* Storage may be unavailable. */ }
  }

  const startStage = (stageIndex: number): void => {
    seenStageOrders.current = []
    otherBoards.current = {}
    const stage = stages[stageIndex] ?? stages[0]
    const stageUnlockedCakeIds = stage.requiredUnlockedCakeId === undefined
      ? getStageCakeIds(stageIndex, unlockedCakeIds)
      : addUniqueValue(getStageCakeIds(stageIndex, unlockedCakeIds), stage.requiredUnlockedCakeId)
    const showTutorial = stageIndex === 0 && !isAdminMode && shouldShowTutorial()
    const firstOrderId = showTutorial
      ? 'half'
      : chooseNextOrderId(getStageOrders(stage.id), stageUnlockedCakeIds, servedCount, combo)

    getResearch().enter(stage, stageServes[stage.id] ?? 0, completedStageIds.includes(stage.id), showTutorial)
    let beginPractice = false
    if (practices[stage.id]) {
      let seen = false
      try { seen = gameStorage.getItem('cake-game:practice-' + stage.id) === 'true' } catch { /* Show practice without storage. */ }
      beginPractice = !seen
      if (beginPractice) getResearch().tutorialStart()
    }
    stageCompletionRef.current = completedStageIds.includes(stage.id)
    setActiveStageIndex(stageIndex)
    setStageServedCount(completedStageIds.includes(stage.id)
      ? stage.targetServes : (stageServes[stage.id] ?? 0))
    setActiveOrderId(firstOrderId)
    setActiveCakeId('shortcake')
    if (
      stage.requiredUnlockedCakeId !== undefined &&
      !unlockedCakeIds.includes(stage.requiredUnlockedCakeId)
    ) {
      setUnlockedCakeIds((currentCakeIds) =>
        addUniqueValue(currentCakeIds, stage.requiredUnlockedCakeId as CakeKind),
      )
    }
    setCurrentCuts(showTutorial ? 2 : defaultCuts)
    setInteractionMode('cut')
    setToppingLayoutIndex(getStageOrders(stage.id).some(order => order.toppingRequest) ? Math.floor(Math.random() * 0xffffffff) : 0)
    setCutBatch(0)
    setBoardPieces([createWholeCakePiece(initialCake)])
    setSelectedPieces([])
    setCutMarkAngles([])
    setCarriedPiece(null)
    setResult(idleResult)
    setStageEarned(0)
    setStageBestCombo(0)
    setCurrentCutDenominators([])
    setTrophyToasts([])
    setStageResultSummary(null)
    setPracticing(beginPractice)
    setGuidedTutorialStep(beginPractice ? 'order' : showTutorial ? 'intro' : null)
    setScreen('playing')
  }

  const completeStage = (
    served: number,
    earned: number,
    stageBestCombo: number,
    newTrophyCount = 0,
  ): void => {
    if (stageCompletionRef.current) {
      return
    }

    playSound('clear')
    getResearch().clear()
    stageCompletionRef.current = true
    const nextStageIndex = activeStageIndex + 1
    const unlockedNextStage = nextStageIndex < stages.length && maxUnlockedStage < nextStageIndex

    setCompletedStageIds((currentStageIds) => addUniqueValue(currentStageIds, activeStage.id))
    setMaxUnlockedStage((currentMax) => Math.max(currentMax, Math.min(nextStageIndex, stages.length - 1)))
    setStageResultSummary({
      stageIndex: activeStageIndex,
      servedCount: served,
      earnedMoney: earned,
      bestCombo: stageBestCombo,
      newTrophyCount,
      unlockedNextStage,
    })
    setResult(idleResult)
    setCarriedPiece(null)
    setTrophyToasts([])
    setScreen('stageResult')
  }

  const clearTray = (): void => {
    if (screen !== 'playing') {
      return
    }

    getResearch().action('reset')
    playSound('reset')
    resetBoardState(activeCake.id)
    setResult(idleResult)
  }

  const resetCakeBoard = (cakeId: CakeKind): void => {
    resetBoardState(cakeId)
    setResult(idleResult)
  }

  const restoreTutorialSnapshot = (tutorialSnapshot: TutorialSnapshot): void => {
    otherBoards.current = tutorialSnapshot.otherBoards
    setActiveStageIndex(tutorialSnapshot.activeStageIndex)
    setStageServedCount(tutorialSnapshot.stageServedCount)
    setActiveOrderId(tutorialSnapshot.activeOrderId)
    setActiveCakeId(tutorialSnapshot.activeCakeId)
    setUnlockedCakeIds(tutorialSnapshot.unlockedCakeIds)
    setCurrentCuts(tutorialSnapshot.currentCuts)
    setInteractionMode(tutorialSnapshot.interactionMode)
    setToppingLayoutIndex(tutorialSnapshot.toppingLayoutIndex)
    setCutBatch(tutorialSnapshot.cutBatch)
    setBoardPieces(tutorialSnapshot.boardPieces)
    setSelectedPieces(tutorialSnapshot.selectedPieces)
    setCutMarkAngles(tutorialSnapshot.cutMarkAngles)
    setCarriedPiece(tutorialSnapshot.carriedPiece)
    setCurrentCutDenominators(tutorialSnapshot.currentCutDenominators)
    setResult(tutorialSnapshot.result)
    stageCompletionRef.current = tutorialSnapshot.stageCompletion
    tutorialSnapshotRef.current = null
  }

  const advanceGuidedTutorial = (): void => {
    getResearch().event('tutorial_advance', { step: guidedTutorialStep })
    if (guidedTutorialStep === 'intro') {
      setTutorialDenominator(2)
      setGuidedTutorialStep('order')
      return
    }

    if (guidedTutorialStep === 'practice-complete') return closePractice(true)
    if (guidedTutorialStep === 'quarter-intro') {
      setTutorialDenominator(4)
      setGuidedTutorialStep('cut')
      return
    }

    if (guidedTutorialStep === 'order') {
      setGuidedTutorialStep(practice ? 'cut' : 'topping')
      return
    }

    if (guidedTutorialStep === 'topping') {
      setGuidedTutorialStep('cut')
      return
    }

    if (guidedTutorialStep === 'combo') {
      setGuidedTutorialStep('trophy')
      return
    }

    if (guidedTutorialStep === 'trophy') {
      const tutorialSnapshot = tutorialSnapshotRef.current
      getResearch().tutorialEnd('complete', tutorialSnapshot === null)

      if (tutorialSnapshot !== null) {
        restoreTutorialSnapshot(tutorialSnapshot)
      } else {
        setCurrentCuts(defaultCuts)
      }
      setGuidedTutorialStep(null)
      rememberTutorialCompletion()
    }
  }

  const handleCutCake = (cuts: number, cutAngles: number[]): void => {
    if (screen !== 'playing') {
      return
    }

    if (practice && (guidedTutorialStep !== 'cut' || cutAngles.some(a => !practice.angles.includes(normalizeAngle(a))))) return
    const nextBatch = cutBatch + 1
    const nextBoardPieces = cutCakePieces(boardPieces, cutAngles, activeToppings, nextBatch, activeCake)
    const hasTutorialPiece = practice
      ? (practice.requiredAngles ?? practice.angles).every(a => cutMarkAngles.includes(a) || cutAngles.includes(a))
      : nextBoardPieces.some(piece => piece.fraction.numerator * tutorialDenominator === piece.fraction.denominator)
    const hasNewCut = nextBoardPieces.length > boardPieces.length ||
      nextBoardPieces.some((piece, index) => piece.pendingCutAngles.length > (boardPieces[index]?.pendingCutAngles.length ?? 0))
    if (hasNewCut) playSound('cut')
    getResearch().action('cut_result', { cuts, cutAngles, before: boardPieces.map(p => p.fraction), after: nextBoardPieces.map(p => p.fraction), split: nextBoardPieces.length > boardPieces.length })

    setCutBatch(nextBatch)
    setCutMarkAngles((currentAngles) => mergeCutMarkAngles(currentAngles, cutAngles))
    setCurrentCutDenominators((currentDenominators) =>
      addUniqueValue(currentDenominators, cuts),
    )
    setBoardPieces(nextBoardPieces)
    setResult(idleResult)
    if (guidedTutorialStep === 'cut' && hasTutorialPiece) {
      setGuidedTutorialStep('move-mode')
    }
  }

  const handleChangeInteractionMode = (mode: InteractionMode): void => {
    if (screen !== 'playing') {
      return
    }

    if (guidedTutorialStep === 'move-mode' && mode !== 'move') {
      return
    }

    setInteractionMode(mode)
    if (mode === 'cut' && guidedTutorialStep === null) {
      setCurrentCuts(defaultCuts)
    }
    if (guidedTutorialStep === 'move-mode' && mode === 'move') {
      setGuidedTutorialStep('move-piece')
    }
  }

  const handleCarryPieceChange = (
    piece: CakePieceModel,
    position: { x: number; y: number } | null,
  ): void => {
    if (screen !== 'playing') {
      return
    }

    setCarriedPiece(
      position === null
        ? null
        : {
            overTray: canDropOnTray(position.x, position.y),
            x: position.x,
            y: position.y,
            piece,
          },
    )
  }

  const handleSelectCake = (cakeId: CakeKind): void => {
    if (screen !== 'playing') {
      return
    }

    if (cakeId === activeCakeId || !stageAvailableCakeIds.includes(cakeId) || !visibleCakes.some((cake) => cake.id === cakeId)) {
      return
    }

    if (activeOrder.items !== undefined) {
      otherBoards.current[activeCakeId] = { pieces: boardPieces, marks: cutMarkAngles }
      const saved = otherBoards.current[cakeId]
      setBoardPieces(saved?.pieces ?? [createWholeCakePiece(getCakeById(cakeId))])
      setCutMarkAngles(saved?.marks ?? [])
      setCarriedPiece(null)
      setActiveCakeId(cakeId)
      setResult(idleResult)
      return
    }
    setActiveCakeId(cakeId)
    resetCakeBoard(cakeId)
  }

  const handleBuyCake = (cakeId: CakeKind): void => {
    if (screen !== 'playing') {
      return
    }

    const cake = getCakeById(cakeId)

    if (
      !visibleCakes.some((visibleCake) => visibleCake.id === cakeId) ||
      unlockedCakeIds.includes(cakeId) ||
      money < cake.price
    ) {
      return
    }

    const nextUnlockedCakeIds = [...unlockedCakeIds, cakeId]
    const nextProgress: TrophyProgress = {
      ...trophyProgress,
      unlockedCakeCount: Math.max(highestUnlockedCakeCount, nextUnlockedCakeIds.length),
    }
    const currentUnlockedTrophyIds = new Set(unlockedTrophyIds)
    const nextUnlockedTrophyIds = new Set(getUnlockedTrophyIds(nextProgress))
    const newlyUnlockedTrophies = trophies.filter(
      (trophy) =>
        nextUnlockedTrophyIds.has(trophy.id) &&
        !currentUnlockedTrophyIds.has(trophy.id),
    )

    setMoney((currentMoney) => currentMoney - cake.price)
    setUnlockedCakeIds(nextUnlockedCakeIds)
    setHighestUnlockedCakeCount((currentCount) => Math.max(currentCount, nextUnlockedCakeIds.length))
    showTrophyToasts(newlyUnlockedTrophies)
    const shouldCompleteStageAfterUnlock =
      stageServedCount >= activeStage.targetServes &&
      stages[activeStageIndex + 1]?.requiredUnlockedCakeId === cakeId

    if (shouldCompleteStageAfterUnlock) {
      completeStage(stageServedCount, stageEarned, stageBestCombo, newlyUnlockedTrophies.length)
      return
    }

    setResult({
      kind: 'bonus',
      title: `${cake.name}を解放しました`,
      detail: newlyUnlockedTrophies.length > 0
          ? `トロフィー ${newlyUnlockedTrophies.length}個獲得！次から注文に登場します。`
          : '今のお客さんはそのまま。次から注文に登場します。',
    })
  }

  const remainingPieces = [...(practice?.pieces ?? [])]
  for (const piece of selectedPieces) {
    const index = remainingPieces.findIndex(d => piece.fraction.numerator * d === piece.fraction.denominator)
    if (index >= 0) remainingPieces.splice(index, 1)
  }
  const handleMovePieceToTray = (piece: CakePieceModel): void => {
    if (screen !== 'playing') {
      return
    }

    setResult(idleResult)

    if (practice && (guidedTutorialStep !== 'move-piece' || !remainingPieces.some(d => piece.fraction.numerator * d === piece.fraction.denominator))) return
    if (!practice && guidedTutorialStep !== null && (piece.fraction.numerator * tutorialDenominator !== piece.fraction.denominator || selectedPieces.length > 0)) return

    if (!boardPieces.some((currentPiece) => currentPiece.id === piece.id)) {
      return
    }

    if (selectedPieces.length >= maxTrayPieces) {
      playSound('retry')
      setResult({
        kind: 'try-again',
        title: 'トレイは3ピースまでです',
        detail: '1つ戻してから試してね。',
      })
      return
    }

    playSound('move')
    setBoardPieces((currentPieces) =>
      currentPieces.filter((currentPiece) => currentPiece.id !== piece.id),
    )
    setSelectedPieces((currentPieces) => {
      if (
        currentPieces.some((currentPiece) => currentPiece.id === piece.id) ||
        currentPieces.length >= maxTrayPieces
      ) {
        return currentPieces
      }

      return [...currentPieces, { ...piece, cakeKind: activeCakeId, toppings: activeToppings.filter(t => {
        const angle = normalizeAngle(t.angle)
        const comparable = piece.endAngle > 360 && angle < piece.startAngle ? angle + 360 : angle
        return comparable >= piece.startAngle && comparable <= piece.endAngle
      }) }]
    })
    if (guidedTutorialStep === 'move-piece' && (!practice || remainingPieces.length === 1)) {
      setGuidedTutorialStep('serve')
    }
  }

  const handleReturnPieceToBoard = (piece: CakePieceModel): void => {
    if (screen !== 'playing') {
      return
    }

    setResult(idleResult)
    setSelectedPieces((currentPieces) =>
      currentPieces.filter((currentPiece) => currentPiece.id !== piece.id),
    )

    const kind = piece.cakeKind ?? activeCakeId
    if (practice) setGuidedTutorialStep('move-piece')
    const returnedPiece = piece
    if (activeOrder.items !== undefined && kind !== activeCakeId) {
      const saved = otherBoards.current[kind]
      const pieces = saved?.pieces ?? []
      otherBoards.current[kind] = {
        pieces: pieces.some(p => p.id === piece.id) ? pieces : [...pieces, returnedPiece],
        marks: saved?.marks ?? [],
      }
      return
    }
    setBoardPieces((currentPieces) =>
      currentPieces.some((currentPiece) => currentPiece.id === piece.id)
        ? currentPieces
        : [...currentPieces, returnedPiece].sort((left, right) => left.startAngle - right.startAngle),
    )
  }

  const handleMovePieceToTrayById = (pieceId: string): void => {
    const piece = boardPieces.find((currentPiece) => currentPiece.id === pieceId)

    if (piece !== undefined) {
      handleMovePieceToTray(piece)
    }
  }

  const handleServe = (allowRecipeMismatch = false): void => {
    if (screen !== 'playing') {
      return
    }

    if (practice && (guidedTutorialStep !== 'serve' || remainingPieces.length)) return
    const { quantityCorrect, cakeCorrect, toppingCorrect, pieceSizeCorrect } = evaluation
    getResearch().action(allowRecipeMismatch ? 'recipe_mismatch_confirm' : 'submit', {
      cakeKind: activeCake.id, target: activeOrder.target, total,
      pieces: selectedPieces.map(p => ({ cakeKind: p.cakeKind ?? activeCakeId, fraction: p.fraction, cutToppingIds: p.cutToppingIds, toppings: p.toppings })),
      quantityCorrect, cakeCorrect, toppingCorrect, pieceSizeCorrect, pieceSizeRule: activeOrder.pieceSizeRule, items: activeOrder.items, toppingRequest: activeOrder.toppingRequest,
      recipeRequired: activeOrder.recipePieces !== undefined,
      recipeMatched: activeOrder.recipePieces === undefined ? null : matchesRecipe(selectedPieces, activeOrder.recipePieces),
      pieceCountMatched: activeOrder.perfectPieceCount === undefined ? null : selectedPieces.length === activeOrder.perfectPieceCount,
      comboBefore: combo,
    })
    if (guidedTutorialStep === null && combo > 0 && (!cakeCorrect || (selectedPieces.length > 0 && (!quantityCorrect || !toppingCorrect || !pieceSizeCorrect)))) {
      getResearch().event('combo_broken', { comboBefore: combo, reason: !cakeCorrect ? 'wrong_cake' : !toppingCorrect ? 'wrong_toppings' : !quantityCorrect ? 'wrong_quantity' : 'wrong_piece_sizes' })
    }

    if (!cakeCorrect) {
      playSound('failure')
      setResult({
        kind: 'try-again',
        ...getCakeFeedback(activeOrder, selectedPieces, activeCakeId),
      })
      if (guidedTutorialStep === null) {
        setCombo(0)
      }
      return
    }

    if (selectedPieces.length === 0) {
      playSound('failure')
      setResult({
        kind: 'try-again',
        title: 'トレイが空だよ',
        detail: 'ピースをのせてね。',
      })
      return
    }

    if (!toppingCorrect) {
      playSound('failure')
      if (!practice) setCombo(0)
      setResult({ kind: 'try-again', ...getToppingFeedback(activeOrder, selectedPieces, activeCakeId, activeToppings) })
      return
    }
    if (activeOrder.items !== undefined && !quantityCorrect) {
      playSound('failure')
      setCombo(0)
      setResult({ kind: 'try-again', ...getCakeFeedback(activeOrder, selectedPieces, activeCakeId) })
      return
    }
    if (quantityCorrect && !pieceSizeCorrect) {
      playSound('failure')
      setCombo(0)
      const countWrong = selectedPieces.length !== activeOrder.perfectPieceCount
      setResult({ kind: 'try-again', title: '量はぴったり！', detail: countWrong
        ? `今は${selectedPieces.length}ピースだよ。${pieceSizeInstruction(activeOrder)}`
        : `ピースの大きさを確認してね。${pieceSizeInstruction(activeOrder)}` })
      return
    }
    if (quantityCorrect) {
      const recipeMatched = matchesRecipe(selectedPieces, activeOrder.recipePieces)
      const pieceCountMatched =
        activeOrder.perfectPieceCount !== undefined &&
        selectedPieces.length === activeOrder.perfectPieceCount
      const hasPerfectEvaluation = recipeMatched || pieceCountMatched

      if (
        activeOrder.recipePieces !== undefined &&
        !recipeMatched &&
        !allowRecipeMismatch
      ) {
        setResult({
          kind: 'warning',
          title: '量はぴったり！',
          detail: `${formatRecipe(activeOrder.recipePieces)} なら+${recipeBonusReward}円。このままわたしますか？`,
          primaryLabel: 'このままわたす',
          secondaryLabel: '作り直す',
        })
        return
      }

      playSound('button')

      if (guidedTutorialStep === 'serve') {
        if (practice) {
          setGuidedTutorialStep('practice-complete')
          return
        }
        const nextOrderId = chooseNextOrderId(
          stageOrders,
          stageAvailableCakeIds,
          servedCount,
          combo,
          activeOrder.id,
          activeOrder.customerName,
        )

        setActiveOrderId(nextOrderId)
        setToppingLayoutIndex((currentIndex) =>
          orders.find(order => order.id === nextOrderId)?.toppingRequest ? Math.floor(Math.random() * 0xffffffff) : getNextToppingLayoutIndex(activeCake.id, currentIndex),
        )
        resetBoardState(activeCake.id)
        if (tutorialDenominator === 2) {
          setGuidedTutorialStep('quarter-intro')
        } else {
          setGuidedTutorialStep('combo')
        }
        setResult(idleResult)
        return
      }

      const cutToppingIds = new Set(selectedPieces.flatMap((piece) => piece.cutToppingIds))
      const orderToppings = activeOrder.items
        ? activeOrder.items.flatMap(item => getCakeToppings(getCakeById(item.cakeKind), toppingLayoutIndex))
        : activeToppings
      const cutToppingLabels = orderToppings
        .filter((topping) => cutToppingIds.has(topping.id))
        .map((topping) => topping.label)
      const allToppingsCut = orderToppings.length > 0 && orderToppings.every((topping) => cutToppingIds.has(topping.id))
      const nextCombo = combo + 1
      const comboReward = Math.max(0, nextCombo - 1) * 50
      const compactPieceReward = selectedPieces.length <= 2 ? compactPieceBonusReward : 0
      const toppingReward = cutToppingLabels.length === 0 ? toppingBonusReward : 0
      const recipeReward = hasPerfectEvaluation ? recipeBonusReward : 0
      const earnedMoney =
        baseReward + comboReward + compactPieceReward + toppingReward + recipeReward
      const nextServedCount = servedCount + 1
      const nextStageServedCount = stageServedCount + 1
      const nextStageCandidate = stages[activeStageIndex + 1]
      const hasMetStageGoal = nextStageServedCount >= activeStage.targetServes
      const isNextStageLocked =
        hasMetStageGoal &&
        nextStageCandidate?.requiredUnlockedCakeId !== undefined &&
        !stageAvailableCakeIds.includes(nextStageCandidate.requiredUnlockedCakeId)
      const nextCleanServes = cleanServes + (cutToppingLabels.length === 0 ? 1 : 0)
      const nextRecipeServes = recipeServes + (recipeMatched ? 1 : 0)
      const combinationKey = getPieceCombinationKey(selectedPieces)
      const nextHalfRecipeSignatures = areFractionsEqual(
        activeOrder.target,
        { numerator: 1, denominator: 2 },
      )
        ? addUniqueValue(halfRecipeSignatures, combinationKey)
        : halfRecipeSignatures
      const nextThreeQuarterRecipeSignatures = areFractionsEqual(
        activeOrder.target,
        { numerator: 3, denominator: 4 },
      )
        ? addUniqueValue(threeQuarterRecipeSignatures, combinationKey)
        : threeQuarterRecipeSignatures
      const nextTwelfthPieceServes = twelfthPieceServes + (
        selectedPieces.some((piece) =>
          areFractionsEqual(piece.fraction, { numerator: 1, denominator: 12 }),
        ) ? 1 : 0
      )
      const nextAllToppingsCutServes = allToppingsCutServes + (allToppingsCut ? 1 : 0)
      const nextThreePieceServes = threePieceServes + (selectedPieces.length === 3 ? 1 : 0)
      const nextServedFractionKeys = addUniqueValue(
        servedFractionKeys,
        formatFraction(activeOrder.target),
      )
      const nextUsedCutDenominators = currentCutDenominators.reduce<number[]>(
        (denominators, denominator) => addUniqueValue(denominators, denominator),
        usedCutDenominators,
      )
      const nextOrderId = chooseNextOrderId(
        stageOrders,
        stageAvailableCakeIds,
        nextServedCount,
        nextCombo,
        activeOrder.id,
        activeOrder.customerName,
      )
      const nextProgress: TrophyProgress = {
        servedCount: nextServedCount,
        bestCombo: Math.max(bestCombo, nextCombo),
        totalEarned: totalEarned + earnedMoney,
        cleanServes: nextCleanServes,
        recipeServes: nextRecipeServes,
        unlockedCakeCount: highestUnlockedCakeCount,
        twelfthPieceServes: nextTwelfthPieceServes,
        allToppingsCutServes: nextAllToppingsCutServes,
        halfRecipeVariations: nextHalfRecipeSignatures.length,
        threeQuarterRecipeVariations: nextThreeQuarterRecipeSignatures.length,
        threePieceServes: nextThreePieceServes,
        distinctFractionsServed: nextServedFractionKeys.length,
        distinctCutDenominators: nextUsedCutDenominators.length,
      }
      const currentUnlockedTrophyIds = new Set(unlockedTrophyIds)
      const nextUnlockedTrophyIds = new Set(getUnlockedTrophyIds(nextProgress))
      const hasStageCleared =
        !stageCompletionRef.current && hasMetStageGoal && !isNextStageLocked
      const newlyUnlockedTrophies = trophies.filter(
        (trophy) =>
          nextUnlockedTrophyIds.has(trophy.id) &&
          !currentUnlockedTrophyIds.has(trophy.id),
      )
      const resultHighlights: string[] = []

      if (pieceCountMatched) {
        resultHighlights.push(`${activeOrder.perfectPieceCount}ピースで最高評価！`)
      }

      if (nextCombo === 1) {
        resultHighlights.push('コンボ開始！')
      }

      if (newlyUnlockedTrophies.length > 0) {
        resultHighlights.push(
          `トロフィー ${newlyUnlockedTrophies.length}個獲得！`,
        )
      }

      if (newlyUnlockedTrophies.length > 0) {
        showTrophyToasts(newlyUnlockedTrophies)
      }

      getResearch().sold({ pieceSizeRule: activeOrder.pieceSizeRule, pieceSizeCorrect, combo: nextCombo, recipeMatched, pieceCountMatched, earnedMoney, recipeRequired: activeOrder.recipePieces !== undefined, pieces: selectedPieces.map(p => p.fraction), toppingCorrect, cakeItems: selectedPieces.map(p => ({ cakeKind: p.cakeKind, fraction: p.fraction, toppings: p.toppings })), stageServes: nextStageServedCount })
      setCombo(nextCombo)
      setBestCombo((currentBestCombo) => Math.max(currentBestCombo, nextCombo))
      setMoney((currentMoney) => currentMoney + earnedMoney)
      setTotalEarned((currentTotalEarned) => currentTotalEarned + earnedMoney)
      setStageEarned((currentStageEarned) => currentStageEarned + earnedMoney)
      setStageBestCombo((currentBest) => Math.max(currentBest, nextCombo))
      setServedCount(nextServedCount)
      setCleanServes(nextCleanServes)
      setRecipeServes(nextRecipeServes)
      setTwelfthPieceServes(nextTwelfthPieceServes)
      setAllToppingsCutServes(nextAllToppingsCutServes)
      setHalfRecipeSignatures(nextHalfRecipeSignatures)
      setThreeQuarterRecipeSignatures(nextThreeQuarterRecipeSignatures)
      setThreePieceServes(nextThreePieceServes)
      setServedFractionKeys(nextServedFractionKeys)
      setUsedCutDenominators(nextUsedCutDenominators)
      setStageServedCount(Math.min(nextStageServedCount, activeStage.targetServes))
      setStageServes((current) => ({
        ...current,
        [activeStage.id]: Math.min(nextStageServedCount, activeStage.targetServes),
      }))
      setActiveOrderId(nextOrderId)
      setToppingLayoutIndex((currentIndex) =>
        orders.find(order => order.id === nextOrderId)?.toppingRequest ? Math.floor(Math.random() * 0xffffffff) : getNextToppingLayoutIndex(activeCake.id, currentIndex),
      )
      resetBoardState(activeCake.id)

      if (hasStageCleared) {
        completeStage(
          nextStageServedCount,
          stageEarned + earnedMoney,
          Math.max(stageBestCombo, nextCombo),
          newlyUnlockedTrophies.length,
        )
        return
      }

      if (cutToppingLabels.length === 0) {
        setResult({
          kind: 'bonus',
          title: isNextStageLocked ? 'チョコケーキを解放しよう' : 'ありがとう！',
          detail: isNextStageLocked
              ? `${nextStageCandidate.title}へ進むには、チョコレートケーキの解放が必要です。`
              : hasPerfectEvaluation ? '最高評価の作り方だね！' : 'きれいに切れているね！',
          earnedMoney,
          combo: nextCombo,
          highlights: resultHighlights,
          trophyHint: newlyUnlockedTrophies.length > 0,
          primaryLabel: '次へ',
        })
        return
      }

      setResult({
        kind: 'success',
        title: isNextStageLocked ? 'チョコケーキを解放しよう' : 'ありがとう！',
        detail: isNextStageLocked
            ? `${nextStageCandidate.title}へ進むには、チョコレートケーキの解放が必要です。`
            : 'ぴったりの量だね。',
        earnedMoney,
        combo: nextCombo,
        highlights: resultHighlights,
          trophyHint: newlyUnlockedTrophies.length > 0,
        primaryLabel: '次へ',
      })
      return
    }

    playSound('failure')
    const comparison = compareFractions(total, activeOrder.target)
    setResult(
      comparison < 0
        ? {
            kind: 'try-again',
            title: 'もう少しほしいな',
            detail: `今 ${formatFraction(total)} ／ 注文 ${formatFraction(activeOrder.target)}`,
          }
        : {
            kind: 'try-again',
            title: '少し多いみたい',
            detail: `今 ${formatFraction(total)} ／ 注文 ${formatFraction(activeOrder.target)}`,
          },
    )
    if (guidedTutorialStep === null) {
      setCombo(0)
    }
  }

  const showStageSelect = (): void => {
    setHelpView(null)
    setIsTrophyListOpen(false)
    getResearch().leave('stage_select')
    setGuidedTutorialStep(null)
    setResult(idleResult)
    setCarriedPiece(null)
    setStageResultSummary(null)
    setScreen('stageSelect')
  }

  const showTitle = (): void => {
    setHelpView(null)
    setIsTrophyListOpen(false)
    showStageSelect()
    setScreen('title')
  }

  const continuePlayingStage = (): void => {
    getResearch().enter(activeStage, stageServedCount, true, false)
    setStageResultSummary(null)
    setResult(idleResult)
    setScreen('playing')
  }

  const handleSelectStage = (stageIndex: number): void => {
    if (stageIndex > maxUnlockedStage) {
      return
    }

    startStage(stageIndex)
  }

  const toggleSound = (): void => {
    setIsSoundEnabled((currentValue) => !currentValue)
  }

  const soundControl = (
    <>
      {isAdminMode ? (screen !== 'playing' && screen !== 'stageResult' ? <div className="admin-indicator admin-indicator--page">ADMIN · ログ OFF</div> : null) : <LogExport open={logExportOpen} onChange={setLogExportOpen} />}
      <audio ref={bgmAudioRef} src={audioAssets.cakeBgm} loop preload="auto" />
    </>
  )

  const soundToggle = (
    <button
      type="button"
      className={`sound-toggle${isSoundEnabled ? ' is-on' : ''}`}
      onClick={toggleSound}
      disabled={helpView !== null || isTrophyListOpen || guidedTutorialStep !== null}
      aria-pressed={isSoundEnabled}
    >
      <span aria-hidden="true">♪</span>
      <span><FuriganaText text={isSoundEnabled ? '音 ON' : '音 OFF'} /></span>
    </button>
  )

  if (screen === 'title') {
    return (
      <>
        {soundControl}
        {soundToggle}
        <TitleScreen onStart={() => setScreen('stageSelect')} />
      </>
    )
  }

  if (screen === 'stageSelect') {
    return (
      <>
        {soundControl}
        {soundToggle}
        <StageSelectScreen
          stages={stages}
          maxUnlockedStage={maxUnlockedStage}
          completedStageIds={completedStageIds}
          onSelectStage={handleSelectStage}
          onBackToTitle={() => setScreen('title')}
        />
      </>
    )
  }

  if (screen === 'chapterResult') {
    return (
      <>
        {soundControl}
        {soundToggle}
        <ChapterResultModal
          stages={stages}
          onSelectStage={showStageSelect}
          onRestart={() => startStage(0)}
        />
      </>
    )
  }

  const mainClassName = [
    'game-shell',
    practice?.order === 'topping-banana-cream' ? 'is-topping-practice' : '',
    screen === 'stageResult' ? 'is-stage-finished' : '',
    carriedPiece === null ? '' : 'is-carrying-piece',
    guidedTutorialStep === null || result.kind !== 'idle' ? '' : `is-guided guided-step-${guidedTutorialStep}`,
  ].filter(Boolean).join(' ')

  return (
    <>
      {soundControl}
      <main className={mainClassName}>
      <header className="game-header">
        {soundToggle}
        <button type="button" className="game-logo" onClick={showTitle} aria-label="ケーキゲームのタイトルへ"><FuriganaText text="分ケーキ" /></button>
        <div className="game-header__destination">
          <a className="button game-header__platform" href={PLATFORM_URL} target="_top"><FuriganaText text="ゲーム一覧へ" /></a>
          {isAdminMode && <div className="admin-indicator">ADMIN · ログ OFF</div>}
        </div>
        <div className="stage-heading"><span>ステージ {activeStageIndex + 1}</span>
          <h1><FuriganaText text={activeStage.title} /></h1>
        </div>
      </header>
      <nav className="workbench-navigation" aria-label="ゲームメニュー">
        <button type="button" className="button stage-select-return" onClick={showStageSelect}><FuriganaText text="← ステージ一覧" /></button>
        <HelpMenu openView={helpView} setOpenView={setHelpView} onOpenTutorial={openGuidedTutorial}
          onPractice={practices[activeStage.id] ? openPractice : undefined} />

      </nav>
      <div className="game-layout">
        <section className="order-area" aria-label="お客さんの注文">
          <CustomerQueue orders={visibleQueueOrders.slice(0, 1)} activeOrderId={activeOrder.id} />
          <OrderBubble emphasizeCakeKind={stageAvailableCakeIds.includes('chocolate')} order={activeOrder} cake={getCakeById(activeOrder.cakeKind)} onHintToggle={open => getResearch().action(open ? 'hint_open' : 'hint_close')} />
        </section>
        <section className="play-area" aria-label="まな板">
          <div className="workbench-heading"><h2 className="asset-label board-label"><span className="badge-text" aria-label="まな板">まな<span className="badge-ruby">板<span className="badge-reading" aria-hidden="true">いた</span></span></span></h2>
            <button type="button" data-se="none" className="button reset-cake" onClick={clearTray} title="トレーと切り方をリセットします">↻ <FuriganaText text="切り直す" /></button>
          </div>
          <div className="cake-selector-slot">
          {showCakeSelector ? <CakeSelector
            cakes={visibleCakes}
            activeCakeId={activeCake.id}
            unlockedCakeIds={stageAvailableCakeIds}
            money={money}
            onSelectCake={handleSelectCake}
            onBuyCake={handleBuyCake}
          /> : null}
          </div>
          <CakeBoard
            key={`${activeOrder.id}-${activeCake.id}-${toppingLayoutIndex}`}
            pieces={boardPieces}
            cake={activeCake}
            toppings={activeToppings}
            cutToppingIds={cutToppingIds}
            cutMarkAngles={cutMarkAngles}
            isTrayFull={selectedPieces.length >= maxTrayPieces}
            isCarryingPiece={carriedPiece !== null}
            interactionMode={interactionMode}
            currentCuts={practice?.cuts ?? (guidedTutorialStep === null ? currentCuts : tutorialDenominator)}
            practiceAngles={practice?.angles}
            practicePieces={practice ? remainingPieces : undefined}
            quarterTutorial={!practice && guidedTutorialStep !== null && tutorialDenominator === 4}
            dimOtherTutorialPieces={guidedTutorialStep === 'move-piece' && (!!practice || tutorialDenominator === 4)}
            tutorialPieceDenominator={!practice && guidedTutorialStep !== null ? tutorialDenominator : undefined}
            tutorialTrayOccupied={!practice && guidedTutorialStep !== null && selectedPieces.length > 0}
            showCuttingGuide={guidedTutorialStep !== 'topping'}
            onCutCake={handleCutCake}
            onMovePieceToTray={handleMovePieceToTray}
            onCarryPieceChange={handleCarryPieceChange}
          />
          <GameControls interactionMode={interactionMode} onChangeInteractionMode={handleChangeInteractionMode} />
        </section>
        <aside className="side-panel">
          {screen === 'playing' ? (
            <ResultMessage
              result={result}
              onDismiss={() => {
                if (guidedTutorialStep === 'serve' && result.kind === 'try-again') {
                  selectedPieces.forEach(handleReturnPieceToBoard)
                  setGuidedTutorialStep('move-piece')
                }
                setResult(idleResult)
              }}
              onConfirm={() => handleServe(true)}
            />
          ) : null}
          <Tray
            isDropReady={carriedPiece?.overTray === true && selectedPieces.length < maxTrayPieces}
            selectedPieces={selectedPieces}
            maxPieces={maxTrayPieces}
            cakeImageUrl={activeCake.imageUrl}
            toppings={activeToppings}
            onRemovePiece={handleReturnPieceToBoard}
            onDropPiece={handleMovePieceToTrayById}
          />
          <button type="button" data-se="none" className={canServeCurrentTray ? 'button serve-button is-ready' : 'button serve-button'} disabled={selectedPieces.length === 0} onClick={() => handleServe()}>
            <FuriganaText text="わたす" />
          </button>
          <p className="tray-return-help"><FuriganaText text="ピースを押すと、まな板に戻せます。" /></p>
          <div className="workbench-score">
            <TrophyShelf trophies={trophies} unlockedTrophyIds={unlockedTrophyIds} progress={trophyProgress} isTrophyListOpen={isTrophyListOpen} setIsTrophyListOpen={setIsTrophyListOpen} />
          <dl className="score-board" aria-label="スコア">
            <div className="score-card score-card--sales">
              <dt><FuriganaText text="売上" /></dt>
              <dd>{money.toLocaleString()}<FuriganaText text="円" /></dd>
            </div>
            <div className={`score-card score-card--combo${combo > 0 ? ' is-active' : ''}${combo >= 5 ? ' is-hot' : ''}`}>
              <dt>コンボ</dt>
              <dd key={combo} className="combo-value">
                <span>{combo}</span>
                <small>COMBO</small>
              </dd>
              <span className="combo-candles" aria-hidden="true">
                {Array.from({ length: Math.min(combo, 5) }, (_, index) => (
                  <i key={index} />
                ))}
              </span>
            </div>
          </dl>
          </div>
        </aside>
      <aside className="status-dock" aria-label="現在の表">
        <section
          className={isStageGoalComplete ? 'stage-card is-complete' : 'stage-card'}
          aria-label="ステージ目標"
        >
          <div className="stage-card__header">
            <small><FuriganaText text="クリア条件" /></small>
            <span><FuriganaText text={isStageGoalComplete ? '達成済み' : `販売した人数：${stageProgressValue} / ${stageProgressTarget}人`} /></span>
          </div>
          <strong><FuriganaText text={activeStage.goal} /></strong>
          <div className="stage-card__meter" aria-hidden="true">
            <span style={{ width: `${stageProgressRatio * 100}%` }} />
          </div>
        </section>
      </aside>
      </div>
      {carriedPiece !== null ? (
        <>
          <img
            className="tool-cursor tool-cursor--move tool-cursor--carrying"
            src={toolImages.move}
            alt=""
            aria-hidden="true"
            style={{ left: carriedPiece.x, top: carriedPiece.y }}
          />
          <div
            className="carry-badge"
            style={{ left: carriedPiece.x, top: carriedPiece.y }}
            aria-live="polite"
          >
            <CakePiecePreview piece={carriedPiece.piece} imageUrl={activeCake.imageUrl} toppings={activeToppings} />
            <span><FuriganaText text="運び中" /></span>
          </div>
        </>
      ) : null}
      <div className="trophy-toast-region" aria-live="polite" aria-atomic="false">
        {trophyToasts.map((toast) => (
          <aside key={toast.id} className="trophy-toast">
            <span className="trophy-toast__icon" aria-hidden="true">★</span>
            <div>
              <strong><FuriganaText text="トロフィー獲得" /></strong>
              <p><FuriganaText text={toast.trophy.title} /></p>
            </div>
          </aside>
        ))}
      </div>
      {screen === 'playing' ? (
        <GuidedTutorial
          step={result.kind === 'idle' ? guidedTutorialStep : null}
          practice={practice && { ...practice, remaining: remainingPieces.length }}
          denominator={tutorialDenominator}
          onAdvance={advanceGuidedTutorial}
          onSkip={skipGuidedTutorial}
        />
      ) : null}
      {screen === 'stageResult' && stageResultSummary !== null ? (
        <StageResultModal
          stage={activeStage}
          summary={stageResultSummary}
          isFinalStage={isFinalStage}
          onReplay={continuePlayingStage}
          onSelectStage={showStageSelect}
          onNextStage={() => {
            if (isFinalStage) {
              setStageResultSummary(null)
              setScreen('chapterResult')
              return
            }

            startStage(activeStageIndex + 1)
          }}
        />
      ) : null}
      </main>
    </>
  )
}

export default App
