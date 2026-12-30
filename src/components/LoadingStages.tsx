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
      className="mt-3 space-y-1.5 rounded-lg border border-line bg-mist px-3 py-2.5"
    >
      {stages.map((stage, index) => {
        const done = index < current
        const active = index === current
        return (
          <div
            key={stage}
            className={cx(
              'flex items-center gap-2 text-[12.5px]',
              done ? 'text-muted' : active ? 'font-medium text-ink' : 'text-subtle',
            )}
          >
            {done ? (
              <Check className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
            ) : active ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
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
  )
}
