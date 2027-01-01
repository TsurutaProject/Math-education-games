import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { CutVisual, ComboVisual } from './TutorialVisual'
import { FuriganaText } from './FuriganaText'

export type GuidedTutorialStep =
  | 'intro'
  | 'quarter-intro'
  | 'practice-complete'
  | 'order'
  | 'topping'
  | 'cut'
  | 'move-mode'
  | 'move-piece'
  | 'serve'
  | 'combo'
  | 'trophy'

interface GuidedTutorialProps {
  practice?: { order: string; goal: string; move: string; remaining: number }
  denominator: 2 | 4
  step: GuidedTutorialStep | null
  onAdvance: () => void
  onSkip: () => void
}

interface CoachPosition {
  left: number
  top: number
  width: number
}

type CoachPlacement = 'above' | 'below' | 'left' | 'right'

const stepContent: Record<Exclude<GuidedTutorialStep, 'intro' | 'quarter-intro' | 'practice-complete'>, { title: string; text: string }> = {
  order: {
    title: 'まずは注文を見よう',
    text: '1/4の注文を確認しよう',
  },
  topping: {
    title: 'トッピングも見よう',
    text: 'トッピングを切らずにわたすと、売上に120円プラス！',
  },
  cut: {
    title: 'ケーキを1/4に切ろう',
    text: '外側から中心へ、2かい切ろう。',
  },
  'move-mode': {
    title: 'トングに持ちかえよう',
    text: '移すを押そう',
  },
  'move-piece': {
    title: '1/4のピースを運ぼう',
    text: 'トレイへ運ぼう',
  },
  serve: {
    title: 'お客さんにわたそう',
    text: '1/4になったら「わたす」！',
  },
  combo: {
    title: 'コンボのしくみ',
    text: '本番では、つづけて成功するとボーナス！',
  },
  trophy: {
    title: 'トロフィーのしくみ',
    text: '達成するとトロフィー獲得',
  },
}

const focusSelectors: Partial<Record<GuidedTutorialStep, string>> = {
  order: '.order-bubble',
  topping: '.cake-board',
  cut: '.cake-board',
  'move-mode': '.mode-button--move',
  'move-piece': '.tray',
  serve: '.serve-button',
  combo: '.score-card--combo',
  trophy: '.trophy-shelf',
}

const placementPriority: Partial<Record<GuidedTutorialStep, CoachPlacement[]>> = {
  order: ['below', 'right', 'left', 'above'],
  topping: ['right', 'below', 'left', 'above'],
  cut: ['right', 'below', 'left', 'above'],
  'move-mode': ['left', 'above', 'right', 'below'],
  'move-piece': ['above', 'below', 'right', 'left'],
  serve: ['left', 'above', 'right', 'below'],
  combo: ['above', 'left', 'right', 'below'],
  trophy: ['right', 'below', 'above', 'left'],
}

const tutorialSteps: Exclude<GuidedTutorialStep, 'intro'>[] = [
  'order',
  'topping',
  'cut',
  'move-mode',
  'move-piece',
  'serve',
  'combo',
  'trophy',
]

export function GuidedTutorial({ practice, step, denominator, onAdvance, onSkip }: GuidedTutorialProps) {
  const coachRef = useRef<HTMLElement | null>(null)
  const [coachPosition, setCoachPosition] = useState<CoachPosition | null>(null)

  useEffect(() => {
    if (step === null || step === 'practice-complete' || (step === 'intro' || step === 'quarter-intro')) {
      return
    }

    const focusTarget = document.querySelector(focusSelectors[step] ?? '')
    focusTarget?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [step])

  useEffect(() => {
    if (step === null || step === 'practice-complete' || (step === 'intro' || step === 'quarter-intro')) {
      return
    }

    const updateCoachPosition = (): void => {
      const focusTarget = document.querySelector(focusSelectors[step] ?? '')
      const coach = coachRef.current

      if (focusTarget === null || coach === null) {
        return
      }

      const margin = 16
      const focusRect = focusTarget.getBoundingClientRect()
      // Keep the whole board-to-tray route clear, not just the drop target.
      const boardRect = step === 'move-piece'
        ? document.querySelector('.cake-board')?.getBoundingClientRect()
        : undefined
      const targetRect = boardRect === undefined ? focusRect : {
        left: Math.min(focusRect.left, boardRect.left),
        right: Math.max(focusRect.right, boardRect.right),
        top: Math.min(focusRect.top, boardRect.top),
        bottom: Math.max(focusRect.bottom, boardRect.bottom),
        width: Math.max(focusRect.right, boardRect.right) - Math.min(focusRect.left, boardRect.left),
        height: Math.max(focusRect.bottom, boardRect.bottom) - Math.min(focusRect.top, boardRect.top),
      }
      const coachRect = coach.getBoundingClientRect()
      const coachWidth = Math.min(680, window.innerWidth - margin * 2)
      const coachHeight = Math.max(coachRect.height, 180)

      const clamp = (value: number, min: number, max: number): number =>
        Math.min(Math.max(value, min), max)

      const getCandidate = (placement: CoachPlacement): CoachPosition => {
        if (placement === 'right') {
          return {
            left: targetRect.right + margin,
            top: targetRect.top + targetRect.height / 2 - coachHeight / 2,
            width: coachWidth,
          }
        }

        if (placement === 'left') {
          return {
            left: targetRect.left - coachWidth - margin,
            top: targetRect.top + targetRect.height / 2 - coachHeight / 2,
            width: coachWidth,
          }
        }

        if (placement === 'below') {
          return {
            left: targetRect.left + targetRect.width / 2 - coachWidth / 2,
            top: targetRect.bottom + margin,
            width: coachWidth,
          }
        }

        return {
          left: targetRect.left + targetRect.width / 2 - coachWidth / 2,
          top: targetRect.top - coachHeight - margin,
          width: coachWidth,
        }
      }

      const fits = (candidate: CoachPosition): boolean =>
        candidate.left >= margin &&
        candidate.left + candidate.width <= window.innerWidth - margin &&
        candidate.top >= margin &&
        candidate.top + coachHeight <= window.innerHeight - margin

      const candidate =
        (placementPriority[step] ?? ['right', 'left', 'below', 'above'])
          .map(getCandidate)
          .find(fits) ?? getCandidate(step === 'move-piece' || step === 'combo' ? 'above' : 'below')

      setCoachPosition({
        left: clamp(candidate.left, margin, window.innerWidth - coachWidth - margin),
        top: clamp(candidate.top, margin, window.innerHeight - coachHeight - margin),
        width: coachWidth,
      })
    }

    const frameId = window.requestAnimationFrame(updateCoachPosition)
    const observer = new ResizeObserver(updateCoachPosition)
    if (coachRef.current) observer.observe(coachRef.current)
    window.addEventListener('resize', updateCoachPosition)
    window.addEventListener('scroll', updateCoachPosition, true)

    return () => {
      observer.disconnect()
      window.cancelAnimationFrame(frameId)
      window.removeEventListener('resize', updateCoachPosition)
      window.removeEventListener('scroll', updateCoachPosition, true)
    }
  }, [step])

  if (step === null) {
    return null
  }

  if (step === 'practice-complete') {
    return (
      <div className="guided-intro" role="dialog" aria-modal="true" aria-labelledby="practice-success">
        <section className="guided-intro__dialog">
          <p className="guided-intro__label">チュートリアル</p>
          <h2 id="practice-success"><FuriganaText text="練習成功！" /></h2>
          <p><FuriganaText text="本番に挑戦しよう！" /></p>
          <button type="button" className="button button--primary practice-start" onClick={onAdvance}>
            <FuriganaText text="本番へ" />
          </button>
        </section>
      </div>
    )
  }

  if ((step === 'intro' || step === 'quarter-intro')) {
    return (
      <div className="guided-intro" role="dialog" aria-modal="true" aria-labelledby="guided-intro-title">
        <section className="guided-intro__dialog">
          <p className="guided-intro__label">チュートリアル</p>
          <h2 id="guided-intro-title"><FuriganaText text={step === 'quarter-intro' ? '半分の練習はできたね！' : 'いっしょに注文を完成させよう'} /></h2>
          <p>
            <FuriganaText text={step === 'quarter-intro' ? 'つぎは1/4を作ろう' : '1/2と1/4をわたす練習をしよう'} />
          </p>
          <div className="guided-intro__actions">
            <button type="button" className="button" onClick={onSkip}>
              あとで
            </button>
            <button type="button" className="button button--primary" onClick={onAdvance}>
              <FuriganaText text={step === 'quarter-intro' ? '1/4の注文のチュートリアルをはじめる' : 'チュートリアルを始める'} />
            </button>
          </div>
        </section>
      </div>
    )
  }

  const template = stepContent[step]
  const content = { title: template.title.replaceAll('1/4', `1/${denominator}`), text: step === 'cut' && denominator === 2 ? '上から下まで、点線をなぞろう。' : template.text.replaceAll('1/4', `1/${denominator}`) }
  if (practice) {
    if (step === 'order') content.text = practice.goal
    if (step === 'cut') {
      content.title = '点線をなぞろう'
      content.text = practice.order === 'topping-banana-cream'
        ? 'バナナとクリームが1つずつ入るように切ろう。'
        : practice.order === 'third-sixth-half'
          ? '1/3 と 1/6 のピースを作ろう。'
          : '中心をとおって、たてとよこに切ろう。'
    }
    if (step === 'move-piece') {
      content.title = practice.move
      content.text = `トレーへ、あと${practice.remaining}ピース！`
    }
    if (step === 'serve') content.text = practice.order === 'topping-banana-cream'
      ? 'バナナとクリームが1つずつかな？'
      : 'ぴったり！「わたす」を押そう。'
  }
  const practiceSteps = practice ? tutorialSteps.filter(s => ['order','cut','move-mode','move-piece','serve'].includes(s)) : denominator === 2 ? tutorialSteps.slice(0, 6) : tutorialSteps.slice(2)
  const stepNumber = practiceSteps.indexOf(step) + 1
  const coachStyle = coachPosition === null
    ? undefined
    : ({
        '--guided-coach-left': `${coachPosition.left}px`,
        '--guided-coach-top': `${coachPosition.top}px`,
        '--guided-coach-width': `${coachPosition.width}px`,
      } as CSSProperties)

  return (
    <>
      <div className="guided-shade" aria-hidden="true" />
      <aside ref={coachRef} className="guided-coach" style={coachStyle} aria-live="polite">
        <div className="guided-coach__header">
          <span><FuriganaText text={practice ? 'ステージの練習' : denominator === 2 ? '半分の練習' : '4分の1の練習'} /><br /><span>{stepNumber} / {practiceSteps.length}</span></span>
          <button type="button" onClick={onSkip}>スキップ</button>
        </div>
        <strong><FuriganaText text={content.title} /></strong>
        <p>{step === 'topping' ? <><span className="guided-topping-line"><FuriganaText text="トッピングを切らずにわたすと、" /></span><span className="guided-topping-line"><FuriganaText text="売上に120円プラス！" /></span></> : <FuriganaText text={content.text} />}</p>
        {step === 'cut' && !practice && <CutVisual smallPiece={denominator === 4} />}
        {step === 'combo' && <ComboVisual />}
        {step === 'order' || step === 'topping' || step === 'combo' || step === 'trophy' ? (
          <button type="button" className="button button--primary" onClick={onAdvance}>
            <FuriganaText
              text={
                step === 'order'
                  ? '注文がわかった'
                  : step === 'topping'
                    ? 'トッピングがわかった'
                  : step === 'combo'
                    ? 'コンボがわかった'
                    : '本番へ進む'
              }
            />
          </button>
        ) : (
          <small><FuriganaText text="光っている場所を操作しよう" /></small>
        )}
      </aside>
    </>
  )
}
