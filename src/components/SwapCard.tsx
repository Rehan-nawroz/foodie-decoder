import { ArrowRight, Check, ShieldAlert } from 'lucide-react'
import type { SwapSuggestion } from '../../shared/types'
import { allergenInlineLabel, formatCostDelta } from '../lib/format'
import { Button, cx, useTilt } from './ui'

function removeLabel(tag: string): string {
  return tag === 'lactose' ? 'lactose' : allergenInlineLabel(tag)
}

const CHIP_BASE =
  'badge3d inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums ring-1 ring-inset ring-black/5'

export function SwapCard({
  suggestion,
  onApply,
  applied = false,
  tourId,
}: {
  suggestion: SwapSuggestion
  onApply: (suggestion: SwapSuggestion) => void
  applied?: boolean
  tourId?: string
}) {
  const blocked = suggestion.status === 'blocked'
  const tilt = useTilt(!blocked)
  const delta = suggestion.costDeltaUsd
  const deltaChip =
    delta === null
      ? 'bg-accent-soft text-subtle'
      : delta < -0.005
        ? 'bg-ok-bg text-ok'
        : delta > 0.005
          ? 'bg-warn-bg text-warn'
          : 'bg-accent-soft text-muted'
  const removesText = suggestion.removes.map(removeLabel).join(', ')
  const addsText = suggestion.adds.map(allergenInlineLabel).join(', ')

  return (
    <article
      {...tilt}
      className={cx(
        'card3d swap-card rounded-card p-5 sm:p-6',
        blocked ? 'border-line bg-mist/70' : 'card3d-hover card-tilt',
      )}
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
        For {suggestion.ingredientName || 'ingredient'}
      </p>
      <h3 className="mt-1.5 text-[15.5px] font-semibold tracking-tight text-ink">
        {suggestion.label}
      </h3>

      {blocked && suggestion.blockedReason && (
        <p className="mt-3 flex gap-2 rounded-control border border-danger/20 bg-danger-bg px-3 py-2 text-[12.5px] font-medium leading-relaxed text-danger">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{suggestion.blockedReason}</span>
        </p>
      )}

      <p className="mt-2.5 text-[13px] leading-relaxed text-muted">{suggestion.note}</p>
      {suggestion.qtyFactor !== 1 && (
        <p className="mt-1 text-[12px] leading-relaxed text-subtle">
          Quantity scales by ×{suggestion.qtyFactor}.
        </p>
      )}

      <div className="mt-3.5 flex flex-wrap gap-1.5">
        <span className={cx(CHIP_BASE, deltaChip)}>
          {delta === null ? 'cost change unknown' : formatCostDelta(delta)}
        </span>
        {removesText && (
          <span className={cx(CHIP_BASE, 'bg-ok-bg text-ok')}>removes {removesText}</span>
        )}
        {addsText ? (
          <span
            className={cx(CHIP_BASE, blocked ? 'bg-danger-bg text-danger' : 'bg-warn-bg text-warn')}
          >
            adds {addsText}
          </span>
        ) : (
          <span className={cx(CHIP_BASE, 'bg-accent-soft text-muted')}>adds none</span>
        )}
      </div>

      <div className="mt-4">
        {blocked ? (
          <Button variant="secondary" icon={ShieldAlert} disabled>
            Not suitable
          </Button>
        ) : (
          <Button
            variant="primary"
            icon={applied ? Check : ArrowRight}
            disabled={applied}
            onClick={() => onApply(suggestion)}
            tourId={tourId}
          >
            {applied ? 'Applied' : 'Apply swap'}
          </Button>
        )}
      </div>
    </article>
  )
}
