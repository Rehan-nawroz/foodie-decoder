import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import {
  APP_NAME,
  DISCLAIMER,
  FDC_CITATION,
  OFF_ATTRIBUTION,
  TRACK_LABEL,
} from '../../shared/constants'
import type { Step } from '../lib/store'
import { SourcesModal } from './SourcesModal'
import { SourcesLink, cx } from './ui'

const STEP_META: Record<Step, { n: number; label: string }> = {
  household: { n: 1, label: 'Household' },
  input: { n: 2, label: 'Input' },
  review: { n: 3, label: 'Review' },
  verdict: { n: 4, label: 'Verdict' },
  swaps: { n: 5, label: 'Swaps' },
}

const STEP_ORDER: Step[] = ['household', 'input', 'review', 'verdict', 'swaps']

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
  const current = STEP_META[step]

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-canvas focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink focus:shadow-card"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-20 border-b border-line bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-5 py-2 sm:px-8">
          <button
            type="button"
            onClick={() => onNavigate('household')}
            className="flex shrink-0 items-center gap-2.5 rounded-lg text-left"
            aria-label={`${APP_NAME} — go to household profile`}
          >
            <img src="/favicon.svg" alt="" className="h-8 w-8 rounded-lg" />
            <span className="text-[15px] font-semibold tracking-tight text-ink sm:text-[17px]">
              {APP_NAME}
            </span>
            <span className="ml-1 hidden rounded-full border border-line bg-mist px-2.5 py-0.5 text-[11px] font-medium text-muted xl:inline">
              Track 5
            </span>
          </button>

          <div className="flex flex-wrap items-center justify-end gap-x-1.5 gap-y-1 sm:gap-x-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent-dark sm:px-2.5 sm:text-[11px]">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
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
                      'inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium transition-colors',
                      isCurrent
                        ? 'bg-accent-soft text-accent-dark'
                        : enabled
                          ? 'text-muted hover:bg-mist hover:text-ink'
                          : 'cursor-not-allowed text-subtle/60',
                    )}
                  >
                    <span className="font-mono text-[11px]">{meta.n}</span>
                    {meta.label}
                  </button>
                )
              })}
            </nav>

            <SourcesLink onClick={openSources} />
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8 sm:py-14">
        <SourcesContext.Provider value={openSources}>{children}</SourcesContext.Provider>
      </main>

      <footer className="border-t border-line bg-mist">
        <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
          <div className="flex flex-col gap-6 border-b border-line pb-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="max-w-xl">
              <div className="flex items-center gap-2">
                <img src="/favicon.svg" alt="" className="h-5 w-5 rounded" />
                <span className="text-sm font-semibold text-ink">{APP_NAME}</span>
              </div>
              <p className="mt-2 text-[12.5px] leading-relaxed text-subtle">{DISCLAIMER}</p>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-1 text-[11.5px] font-medium text-subtle">
                Local build · not published
              </span>
              <button
                type="button"
                onClick={openSources}
                className="inline-flex h-9 items-center text-[12px] font-medium text-muted hover:text-ink hover:underline hover:underline-offset-4"
              >
                Sources &amp; method
              </button>
            </div>
          </div>
          <div className="mt-5 space-y-1.5 text-[11.5px] leading-relaxed text-subtle">
            <p>{FDC_CITATION}</p>
            <p>{OFF_ATTRIBUTION}</p>
            <p>
              Estimated from USDA ERS/BLS U.S. average retail prices, November 2026; actual shelf
              prices vary.
            </p>
            <p>{TRACK_LABEL} · Apache-2.0 License.</p>
          </div>
        </div>
      </footer>

      <SourcesModal open={sourcesOpen} onClose={closeSources} />
    </div>
  )
}
