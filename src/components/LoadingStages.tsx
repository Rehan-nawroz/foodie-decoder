import { Check, Loader2 } from 'lucide-react'
import { cx } from './ui'

export function LoadingStages({
  stages,
  activeIndex,
}: {
  stages: string[]
  activeIndex: number
}) {
  const current = Math.min(Math.max(activeIndex, 0), Math.max(stages.length - 1, 0))
  return (
    <div
      role="status"
      aria-live="polite"
      className="inset-panel mt-4 overflow-hidden rounded-control border border-line bg-mist"
    >
      <div className="progress3d relative h-1 w-full overflow-hidden" aria-hidden="true">
        <div className="loading-bar absolute inset-y-0 left-0 w-1/4 rounded-full" />
      </div>
      <div className="space-y-1.5 px-3.5 py-3">
        {stages.map((stage, index) => {
          const done = index < current
          const active = index === current
          return (
            <div
              key={stage}
              className={cx(
                'flex items-center gap-2.5 text-[12.5px]',
                done ? 'text-muted' : active ? 'font-medium text-ink' : 'text-subtle',
              )}
            >
              {done ? (
                <Check className="h-3.5 w-3.5 text-ink" aria-hidden="true" />
              ) : active ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-ink" aria-hidden="true" />
              ) : (
                <span
                  className="h-3.5 w-3.5 rounded-full border border-line-strong"
                  aria-hidden="true"
                />
              )}
              {stage}
            </div>
          )
        })}
      </div>
    </div>
  )
}
