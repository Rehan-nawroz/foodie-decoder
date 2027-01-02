import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { ArrowUp, PlayCircle } from 'lucide-react'
import {
  APP_NAME,
  DISCLAIMER,
  FDC_CITATION,
  OFF_ATTRIBUTION,
  TRACK_LABEL,
} from '../../shared/constants'
import type { Step } from '../lib/store'
import { SourcesModal } from './SourcesModal'
import { useTutorial } from './Tutorial'
import { Button, SourcesLink, cx } from './ui'

const STEP_META: Record<Step, { n: number; label: string }> = {
  household: { n: 1, label: 'Household' },
  input: { n: 2, label: 'Input' },
  review: { n: 3, label: 'Review' },
  verdict: { n: 4, label: 'Verdict' },
  swaps: { n: 5, label: 'Swaps' },
}

const STEP_ORDER: Step[] = ['household', 'input', 'review', 'verdict', 'swaps']

const TICKER_ITEMS = [
  'Decode the dish',
  'Check the label',
  'Find a swap',
  'Feed every plate',
  'HackTheCure 2026 · Track 5',
  'Use made-up details',
]

function TickerGroup({ duplicate = false }: { duplicate?: boolean }) {
  return (
    <div className={cx('ticker-group', duplicate && 'ticker-dup')} aria-hidden={duplicate ? 'true' : undefined}>
      {TICKER_ITEMS.map((item) => (
        <span key={item} className="ticker-item">
          <span className="ticker-diamond" aria-hidden="true" />
          {item}
        </span>
      ))}
    </div>
  )
}

export const SourcesContext = createContext<() => void>(() => undefined)

export function useOpenSources(): () => void {
  return useContext(SourcesContext)
}

export function AppShell({
  step,
  canNavigate,
  onNavigate,
  children,
}: {
  step: Step
  canNavigate: (step: Step) => boolean
  onNavigate: (step: Step) => void
  children: ReactNode
}) {
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const openSources = useCallback(() => setSourcesOpen(true), [])
  const closeSources = useCallback(() => setSourcesOpen(false), [])
  const { startTour } = useTutorial()
  const current = STEP_META[step]
  const progressPct = (current.n / STEP_ORDER.length) * 100
  const scrollToTop = () => {
    if (typeof window === 'undefined') return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-canvas">
      <div className="app-ambient" aria-hidden="true">
        <div className="app-ambient-lines" />
        <div className="app-ambient-frame" />
        <div className="app-ambient-halftone" />
        <div className="app-ambient-orbit" />
        <svg
          className="app-ambient-art"
          viewBox="0 0 1440 1000"
          preserveAspectRatio="xMidYMid slice"
          xmlns="http://www.w3.org/2000/svg"
        >
          <g fill="none" strokeLinecap="round">
            <path
              className="paper-highlight paper-highlight-a"
              d="M-40 148 C 140 96, 270 200, 486 146"
            />
            <path
              className="paper-highlight paper-highlight-b"
              d="M1010 906 C 1180 842, 1330 912, 1496 818"
            />
            <path className="paper-doodle" d="M66 744 q 30 -42 60 0 t 60 0 t 60 0" />
            <path className="paper-cross" d="M1200 148 l34 -34M1234 148 l-34 -34" />
            <path className="paper-rule" d="M118 910 h120M118 920 h74" />
          </g>
          <g className="paper-note">
            <text x="36" y="684">
              NOTES / DECODE
            </text>
            <text x="1404" y="952" textAnchor="end">
              PAGE {String(current.n).padStart(2, '0')}
            </text>
          </g>
        </svg>
        <svg
          className="app-ambient-grain"
          viewBox="0 0 1440 1000"
          preserveAspectRatio="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <filter id="paper-grain-filter">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.82"
              numOctaves="3"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="1440" height="1000" filter="url(#paper-grain-filter)" />
        </svg>
      </div>

      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-canvas focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink focus:shadow-card"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-20 bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex min-h-[68px] max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-5 py-2.5 sm:px-8">
          <button
            type="button"
            onClick={() => onNavigate('household')}
            className="brand-button flex min-h-11 shrink-0 items-center gap-2.5 rounded-control text-left"
            aria-label={`${APP_NAME} — go to household profile`}
          >
            <img src="/brand-lockup.svg" alt="" className="brand-mark h-8 w-auto sm:h-9" />
            <span className="ml-1 hidden rounded-full border border-line bg-mist px-2.5 py-0.5 text-[11px] font-medium text-muted xl:inline">
              Track 5
            </span>
          </button>

          <div className="flex flex-wrap items-center justify-end gap-x-1.5 gap-y-1 sm:gap-x-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-mist px-2.5 py-1 text-[10.5px] font-semibold text-muted sm:text-[11px]">
              <span
                className="demo-dot h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_0_2px_rgba(99,91,255,0.18)]"
                aria-hidden="true"
              />
              Demo mode
            </span>

            <span className="text-[12px] font-medium text-muted lg:hidden">
              <span aria-hidden="true">
                Step {current.n} of 5
              </span>
              <span className="sr-only">
                Step {current.n} of 5: {current.label}
              </span>
            </span>

            <nav aria-label="Progress" className="hidden items-center gap-1 lg:flex">
              {STEP_ORDER.map((item) => {
                const meta = STEP_META[item]
                const isCurrent = item === step
                const enabled = canNavigate(item)
                return (
                  <button
                    key={item}
                    type="button"
                    aria-current={isCurrent ? 'step' : undefined}
                    disabled={!enabled}
                    onClick={() => onNavigate(item)}
                    className={cx(
                      'inline-flex h-9 items-center gap-1.5 rounded-control px-2.5 text-[13px] font-medium transition-colors',
                      isCurrent
                        ? 'slab3d-black-static'
                        : enabled
                          ? 'text-muted hover:bg-mist hover:text-ink'
                          : 'cursor-not-allowed text-subtle/50',
                    )}
                  >
                    <span className="font-mono text-[11px] opacity-70">{meta.n}</span>
                    {meta.label}
                  </button>
                )
              })}
            </nav>

            <button
              type="button"
              onClick={startTour}
              aria-label="Open guided tutorial"
              className="guide-trigger inline-flex h-11 w-11 items-center justify-center gap-1.5 rounded-control px-0 text-[13px] font-medium text-muted transition-colors hover:bg-mist hover:text-ink sm:w-auto sm:px-2.5 sm:text-sm"
            >
              <PlayCircle className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Guide</span>
            </button>

            <SourcesLink onClick={openSources} />
          </div>
        </div>
        <div className="progress3d h-1 w-full" aria-hidden="true">
          <div
            className="progress3d-fill h-full transition-[width] duration-500 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      <div className="kinetic-ticker">
        <div className="ticker-track">
          <TickerGroup />
          <TickerGroup duplicate />
        </div>
      </div>

      <main
        id="main"
        className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8 sm:py-14"
      >
        <SourcesContext.Provider value={openSources}>{children}</SourcesContext.Provider>
      </main>

      <footer className="relative z-10 border-t border-line bg-mist">
        <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-12">
          <div className="flex flex-col gap-6 border-b border-line pb-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="max-w-xl">
              <div className="flex items-center gap-2">
                <img src="/brand-lockup.svg" alt={APP_NAME} className="footer-lockup h-6 w-auto" />
              </div>
              <p className="mt-2.5 text-[13px] font-medium text-ink">
                Recipes decoded for every plate at the table.
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-subtle">{DISCLAIMER}</p>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-1 text-[11.5px] font-medium text-subtle">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                Hackathon demo
              </span>
              <button
                type="button"
                onClick={openSources}
                className="inline-flex h-11 items-center rounded-control px-2 text-[12px] font-medium text-muted transition-colors hover:bg-canvas hover:text-accent-dark"
              >
                Sources &amp; method
              </button>
              <button
                type="button"
                onClick={startTour}
                className="inline-flex h-11 items-center gap-1.5 rounded-control px-2 text-[12px] font-medium text-muted transition-colors hover:bg-canvas hover:text-accent-dark"
              >
                <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Replay tutorial
              </button>
              <Button variant="secondary" icon={ArrowUp} className="mt-1" onClick={scrollToTop}>
                Back to top
              </Button>
            </div>
          </div>
          <p className="footer-big-word mt-5" aria-hidden="true">
            Decode the dish.
          </p>
          <div className="mt-5 rounded-control border border-line bg-canvas px-3.5 py-3 text-[12px] leading-relaxed text-muted">
            <p>
              <span className="font-semibold text-ink">Hackathon project:</span> built for{' '}
              {TRACK_LABEL}.
            </p>
            <p className="mt-1">
              Demo only — do not enter your real personal or health information. Use the demo
              household or made-up details.
            </p>
          </div>
          <div className="mt-5 space-y-1.5 text-[11.5px] leading-relaxed text-subtle">
            <p>{FDC_CITATION}</p>
            <p>{OFF_ATTRIBUTION}</p>
            <p>
              Estimated from USDA ERS/BLS U.S. average retail prices, November 2026; actual shelf
              prices vary.
            </p>
            <p>© 2026 Rehan Nawroz · Licensed under GNU GPL-3.0-or-later.</p>
          </div>
        </div>
      </footer>

      <SourcesModal open={sourcesOpen} onClose={closeSources} />
    </div>
  )
}
