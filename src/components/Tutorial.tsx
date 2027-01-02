import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardList,
  MousePointerClick,
  PlayCircle,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { AppStore, Step } from '../lib/store'
import { demoRecipes } from '../lib/demo'
import { ConfettiBurst } from './ConfettiBurst'
import { Button, Eyebrow } from './ui'

export const TUTORIAL_STORAGE_KEY = 'foodiedecoder.v1.tutorial'

function readTutorialSeen(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(TUTORIAL_STORAGE_KEY) !== null
  } catch {
    return false
  }
}

function markTutorialSeen(value: 'done' | 'skipped') {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(TUTORIAL_STORAGE_KEY, value)
  } catch {
    // Storage can be unavailable in private mode; the tour still works for this session.
  }
}

interface TutorialContextValue {
  startTour: () => void
  active: boolean
}

const TutorialContext = createContext<TutorialContextValue>({
  startTour: () => undefined,
  active: false,
})

export function useTutorial(): TutorialContextValue {
  return useContext(TutorialContext)
}

interface TourStep {
  id: string
  screen: Step
  target?: string
  title: string
  body: string
  hint?: string
  primaryLabel: string
  advanceOnTargetClick?: boolean
  action: (store: AppStore) => boolean | void
  canProceed?: (store: AppStore) => boolean
}

function loadDemoTikka(store: AppStore) {
  const recipes = demoRecipes()
  const tikka = recipes.find((recipe) => recipe.dishName === 'Chicken Tikka Masala') ?? recipes[0]
  if (tikka) store.startRecipe(tikka)
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'household-demo',
    screen: 'household',
    target: 'load-demo',
    title: 'Load the demo family',
    body: 'Foodie Decoder checks every recipe for the people you cook for. Click the highlighted button to load four demo people: Alina, Ayesha (milk allergy and diabetes), Bilal (hypertension), and Zara (peanut and sesame allergies, lactose intolerance). You can edit them or add your own below.',
    hint: 'Click “Load demo household”, or press the purple button below.',
    primaryLabel: 'Load demo household',
    advanceOnTargetClick: true,
    action: (store) => {
      store.loadDemoHousehold()
    },
  },
  {
    id: 'household-continue',
    screen: 'household',
    target: 'continue-input',
    title: 'Continue to the recipe',
    body: 'Your household is saved only in this browser. Names, ages, allergies and conditions never leave this device. When you are ready, move on to the recipe step.',
    hint: 'Click “Continue to Input” or press the purple button below.',
    primaryLabel: 'Continue to Input',
    advanceOnTargetClick: true,
    action: (store) => {
      if (!store.canNavigate('input')) return false
      store.goTo('input')
    },
    canProceed: (store) => store.canNavigate('input'),
  },
  {
    id: 'input-demo',
    screen: 'input',
    target: 'demo-recipe',
    title: 'Pick a recipe',
    body: 'You can paste a TikTok or YouTube link, upload a recipe photo, type a dish name, or paste recipe text. For the tour, load Chicken Tikka Masala — a demo recipe with cached nutrition data so it works offline.',
    hint: 'Click a demo recipe card or press the purple button below.',
    primaryLabel: 'Load Chicken Tikka Masala',
    advanceOnTargetClick: true,
    action: (store) => {
      loadDemoTikka(store)
    },
  },
  {
    id: 'review-analyze',
    screen: 'review',
    target: 'analyze',
    title: 'Check the ingredients',
    body: 'This is the required review step: fix any name, amount, unit, or food match. The pill on each row shows how confident the match is — anything unverified stays UNKNOWN and is never treated as OK. When it looks right, press Analyze household.',
    hint: 'Click “Analyze household” or press the purple button below.',
    primaryLabel: 'Analyze household',
    advanceOnTargetClick: true,
    action: (store) => store.analyze(),
  },
  {
    id: 'verdict-read',
    screen: 'verdict',
    target: 'member-verdict',
    title: 'Read the verdict — and why',
    body: 'Each person gets their own card. DANGER means the recipe contains an allergen they have (or too much lactose). CAUTION means traces or a high screening value. UNKNOWN means we could not verify an ingredient. OK means no known conflict — still check the label. Every card explains the reason in plain English and what to do next.',
    hint: 'Look at the highlighted card, then press “Show me swaps”.',
    primaryLabel: 'Show me swaps',
    advanceOnTargetClick: false,
    action: (store) => {
      if (!store.canNavigate('swaps')) return false
      store.goTo('swaps')
    },
    canProceed: (store) => store.canNavigate('swaps'),
  },
  {
    id: 'swaps-apply',
    screen: 'swaps',
    target: 'apply-swap',
    title: 'Try a swap',
    body: 'Swaps replace an ingredient to remove an allergen or lower sugar, sodium or cost. Green chips show what it removes; red “Not suitable” swaps are blocked because they would add an allergen someone in your household has. Apply the highlighted swap to see the verdict and cost update instantly.',
    hint: 'Click “Apply swap” or press the purple button below.',
    primaryLabel: 'Apply a swap for me',
    advanceOnTargetClick: true,
    action: (store) => {
      const suggestion = store.analysis?.swaps.find(
        (swap) => swap.status === 'recommended' && swap.ingredientId,
      )
      if (suggestion) store.applySwap(suggestion)
    },
  },
]

const WELCOME_STEPS: { icon: LucideIcon; title: string; detail: string }[] = [
  {
    icon: Users,
    title: 'Who you cook for',
    detail: 'Add people, their allergies and conditions, and a weekly budget.',
  },
  {
    icon: ClipboardList,
    title: 'The recipe',
    detail: 'Paste a link, upload a photo, type a dish name, or paste recipe text.',
  },
  {
    icon: Activity,
    title: 'The verdict',
    detail: "See each person's status and why, the cost per serving, and swaps that help.",
  },
]

function WelcomeModal({
  open,
  onStart,
  onSkip,
}: {
  open: boolean
  onStart: () => void
  onSkip: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const dialog = dialogRef.current
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialog?.focus()

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onSkip()
        return
      }
      if (event.key !== 'Tab' || !dialog) return
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (focusable.length === 0) {
        event.preventDefault()
        dialog.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || active === dialog || !dialog.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || active === dialog || !dialog.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus?.()
    }
  }, [open, onSkip])

  if (!open) return null

  return (
    <div className="modal-scrim backdrop-enter fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/60 p-4 backdrop-blur-sm sm:p-8">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-title"
        tabIndex={-1}
        className="card3d card3d-accent modal-enter relative w-full max-w-lg rounded-card p-6 focus:outline-none sm:p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Eyebrow>Quick tutorial</Eyebrow>
          <span className="sticker-badge" aria-hidden="true">
            60-second tour
          </span>
        </div>
        <h2
          id="welcome-title"
          className="mt-2.5 text-[26px] font-semibold leading-[1.1] tracking-[-0.025em] text-ink sm:text-[30px]"
        >
          Welcome to Foodie Decoder
        </h2>
        <p className="mt-2.5 text-[14px] leading-relaxed text-muted">
          It reads a recipe and tells you, person by person, if it is DANGER, CAUTION, UNKNOWN or
          OK — and exactly why in plain English.
        </p>

        <ol className="mt-4 space-y-2.5">
          {WELCOME_STEPS.map((item) => {
            const Icon = item.icon
            return (
              <li
                key={item.title}
                className="inset-panel flex gap-3 rounded-control border border-line bg-mist/70 px-3 py-2.5"
              >
                <span className="tile3d h-9 w-9 shrink-0 rounded-control" aria-hidden="true">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold leading-snug text-ink">{item.title}</p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-muted">{item.detail}</p>
                </div>
              </li>
            )
          })}
        </ol>

        <p className="mt-4 text-[12px] leading-relaxed text-subtle">
          Takes about 60 seconds. The tour loads a demo family and recipe so you can click along.
          Your household data stays in this browser. Hackathon demo — do not enter your real
          personal or health information.
        </p>

        <div className="mt-5 flex flex-col gap-2">
          <Button variant="primary" icon={PlayCircle} className="w-full" onClick={onStart}>
            Start the 60-second tour
          </Button>
          <Button variant="secondary" className="w-full" onClick={onSkip}>
            Skip — I&rsquo;ll explore on my own
          </Button>
        </div>
      </div>
    </div>
  )
}

function TourOverlay({
  store,
  index,
  setIndex,
  onFinish,
  onSkip,
}: {
  store: AppStore
  index: number
  setIndex: Dispatch<SetStateAction<number | null>>
  onFinish: () => void
  onSkip: () => void
}) {
  const total = TOUR_STEPS.length
  const isFinish = index >= total
  const step = isFinish ? null : TOUR_STEPS[index]
  const primaryRef = useRef<HTMLButtonElement>(null)
  const progressPct = isFinish ? 100 : ((index + 1) / total) * 100
  const primaryLabel = isFinish ? 'Finish tour' : (step?.primaryLabel ?? 'Next')
  const primaryDisabled = step?.canProceed ? !step.canProceed(store) : false

  useEffect(() => {
    primaryRef.current?.focus({ preventScroll: true })
  }, [index, isFinish])

  useEffect(() => {
    if (!step?.target) return
    let frame = 0
    const cleanups: (() => void)[] = []

    const attach = (): boolean => {
      const candidates = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-tour="${step.target}"]`),
      )
      const target = candidates.find((el) => el.getClientRects().length > 0)
      if (!target) return false

      target.classList.add('tutorial-target')
      cleanups.push(() => target.classList.remove('tutorial-target'))

      let ancestor = target.parentElement
      while (ancestor && ancestor !== document.body) {
        const style = getComputedStyle(ancestor)
        const persistentTransform =
          style.transform !== 'none' && style.animationName === 'none'
        const transitionProps = style.transitionProperty
        const mayCreateContext =
          style.zIndex !== 'auto' ||
          style.position === 'sticky' ||
          style.position === 'fixed' ||
          persistentTransform ||
          style.willChange.includes('transform') ||
          transitionProps.includes('transform') ||
          transitionProps === 'all'
        if (mayCreateContext) {
          const liftClass = style.position === 'static' ? 'tutorial-lift-pos' : 'tutorial-lift'
          ancestor.classList.add(liftClass)
          const lifted = ancestor
          cleanups.push(() => lifted.classList.remove(liftClass))
        }
        ancestor = ancestor.parentElement
      }

      let inSticky = false
      let probe: HTMLElement | null = target
      while (probe && probe !== document.body) {
        const position = getComputedStyle(probe).position
        if (position === 'sticky' || position === 'fixed') {
          inSticky = true
          break
        }
        probe = probe.parentElement
      }
      if (!inSticky) {
        target.scrollIntoView({ behavior: 'instant', block: 'center' })
      }

      if (step.advanceOnTargetClick) {
        const handleClick = () => setIndex((current) => (current === null ? 0 : current + 1))
        target.addEventListener('click', handleClick)
        cleanups.push(() => target.removeEventListener('click', handleClick))
      }
      return true
    }

    if (!attach()) {
      frame = requestAnimationFrame(() => {
        if (!attach()) {
          frame = requestAnimationFrame(() => {
            attach()
          })
        }
      })
    }

    return () => {
      cancelAnimationFrame(frame)
      cleanups.forEach((cleanup) => cleanup())
    }
  }, [step, store.step, setIndex])

  const handlePrimary = () => {
    if (isFinish || !step) {
      onFinish()
      return
    }
    if (primaryDisabled) return
    const result = step.action(store)
    if (result === false) return
    setIndex((current) => (current === null ? 0 : current + 1))
  }

  const handleBack = () => {
    if (index === 0) return
    const previous = index - 1 < total ? TOUR_STEPS[index - 1] : TOUR_STEPS[total - 1]
    if (!previous) return
    if (previous.screen !== store.step) {
      if (!store.canNavigate(previous.screen)) return
      store.goTo(previous.screen)
    }
    setIndex((current) => Math.max(0, (current ?? 0) - 1))
  }

  return (
    <>
      <div
        className="modal-scrim fixed inset-0 z-40 bg-ink/55 backdrop-blur-[2px]"
        aria-hidden="true"
      />
      {isFinish && <ConfettiBurst />}
      <section
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        className="card3d card3d-accent tour-card fixed bottom-4 left-1/2 z-50 max-h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-y-auto rounded-card p-5 sm:bottom-6 sm:p-6 xl:bottom-6 xl:left-auto xl:right-6 xl:w-[28rem] xl:max-w-none xl:translate-x-0"
      >
        <div className="flex items-center justify-between gap-3">
          <Eyebrow>{isFinish ? 'Tutorial complete' : `Tutorial · Step ${index + 1} of ${total}`}</Eyebrow>
          <button
            type="button"
            onClick={onSkip}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-control px-2 text-[12px] font-medium text-muted transition-colors hover:bg-mist hover:text-ink"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Skip
          </button>
        </div>

        <div className="progress3d mt-2.5 h-1.5 w-full overflow-hidden rounded-full" aria-hidden="true">
          <div
            className="progress3d-fill h-full rounded-full transition-[width] duration-300 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <h2
          id="tour-title"
          className="mt-3 text-[21px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[23px]"
        >
          {isFinish ? "You did it — that's the whole flow" : step?.title}
        </h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted sm:text-[14px]">
          {isFinish
            ? 'You set up a household, loaded a recipe, checked the ingredients, read a per-person verdict with reasons, and tried a swap. Replay this tour anytime from Guide in the header. To try your own recipe, press Start over on the swaps page.'
            : step?.body}
        </p>

        {step?.hint && (
          <p className="mt-3 flex items-start gap-2 rounded-control border border-accent/30 bg-accent-soft/60 px-3 py-2 text-[12.5px] font-medium leading-relaxed text-accent-dark">
            <MousePointerClick className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{step.hint}</span>
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleBack}
            disabled={index === 0}
            className="inline-flex h-11 items-center gap-1.5 rounded-control px-2.5 text-sm font-medium text-muted transition-colors hover:bg-mist hover:text-ink disabled:pointer-events-none disabled:opacity-40"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back
          </button>
          <button
            ref={primaryRef}
            type="button"
            onClick={handlePrimary}
            disabled={primaryDisabled}
            className="btn3d btn3d-black inline-flex h-11 items-center justify-center gap-2 rounded-control bg-ink px-5 text-sm font-semibold text-white hover:bg-ink-soft disabled:pointer-events-none disabled:opacity-50"
          >
            <span className="btn-shine" aria-hidden="true" />
            <span className="btn-label">
              {isFinish ? (
                <Check className="btn-icon h-4 w-4" aria-hidden="true" />
              ) : (
                <ArrowRight className="btn-icon h-4 w-4" aria-hidden="true" />
              )}
              {primaryLabel}
            </span>
          </button>
        </div>
      </section>
    </>
  )
}

export function TutorialProvider({
  store,
  children,
}: {
  store: AppStore
  children: ReactNode
}) {
  const [welcomeOpen, setWelcomeOpen] = useState(false)
  const [tourIndex, setTourIndex] = useState<number | null>(null)
  const active = tourIndex !== null

  const startTour = useCallback(() => {
    markTutorialSeen('done')
    setWelcomeOpen(false)
    store.goTo('household')
    setTourIndex(0)
  }, [store])

  const handleWelcomeSkip = useCallback(() => {
    markTutorialSeen('skipped')
    setWelcomeOpen(false)
  }, [])

  const finishTour = useCallback(() => {
    markTutorialSeen('done')
    setTourIndex(null)
  }, [])

  const skipTour = useCallback(() => {
    markTutorialSeen('skipped')
    setTourIndex(null)
  }, [])

  useEffect(() => {
    if (!readTutorialSeen()) setWelcomeOpen(true)
  }, [])

  const value = useMemo(() => ({ startTour, active }), [startTour, active])

  return (
    <TutorialContext.Provider value={value}>
      {children}
      <WelcomeModal open={welcomeOpen} onStart={startTour} onSkip={handleWelcomeSkip} />
      {active && (
        <TourOverlay
          store={store}
          index={tourIndex}
          setIndex={setTourIndex}
          onFinish={finishTour}
          onSkip={skipTour}
        />
      )}
    </TutorialContext.Provider>
  )
}
