import { ArrowRight, ShieldAlert } from 'lucide-react'
import type { SwapSuggestion } from '../../shared/types'
import { allergenInlineLabel, formatCostDelta } from '../lib/format'
import { Button, cx } from './ui'

function removeLabel(tag: string): string {
  return tag === 'lactose' ? 'lactose' : allergenInlineLabel(tag)
}

const CHIP_BASE =
  'inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums'

export function SwapCard({
  suggestion,
  onApply,
  applied = false,
}: {
  suggestion: SwapSuggestion
  onApply: (suggestion: SwapSuggestion) => void
  applied?: boolean
}) {
  const blocked = suggestion.status === 'blocked'
  const delta = suggestion.costDeltaUsd
  const deltaChip =
    delta === null
      ? 'bg-mist text-subtle'
      : delta < -0.005
        ? 'bg-ok-bg text-ok'
        : delta > 0.005
          ? 'bg-warn-bg text-warn'
          : 'bg-mist text-muted'
  const removesText = suggestion.removes.map(removeLabel).join(', ')
  const addsText = suggestion.adds.map(allergenInlineLabel).join(', ')

  return (
    <article
      className={cx(
        'rounded-card border p-5 shadow-card',
        blocked ? 'border-danger/30 bg-danger-bg/40' : 'border-line bg-canvas',
      )}
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-subtle">
        For {suggestion.ingredientName || 'ingredient'}
      </p>
      <h3 className="mt-1 text-[15px] font-semibold tracking-tight text-ink">
        {suggestion.label}
      </h3>

      {blocked && suggestion.blockedReason && (
        <p className="mt-2 flex gap-2 text-[13px] font-medium leading-relaxed text-danger">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{suggestion.blockedReason}</span>
        </p>
      )}

      <p className="mt-2 text-[13px] leading-relaxed text-muted">{suggestion.note}</p>
      {suggestion.qtyFactor !== 1 && (
        <p className="mt-1 text-[12px] leading-relaxed text-subtle">
          Quantity scales by ×{suggestion.qtyFactor}.
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-1.5">
        <span className={cx(CHIP_BASE, deltaChip)}>
          {delta === null ? 'cost change unknown' : formatCostDelta(delta)}
        </span>
        {removesText && (
          <span className={cx(CHIP_BASE, 'bg-ok-bg text-ok')}>removes {removesText}</span>
        )}
        {addsText ? (
          <span className={cx(CHIP_BASE, blocked ? 'bg-danger-bg text-danger' : 'bg-warn-bg text-warn')}>
            adds {addsText}
          </span>
        ) : (
          <span className={cx(CHIP_BASE, 'bg-mist text-muted')}>adds none</span>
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
            icon={ArrowRight}
            disabled={applied}
            onClick={() => onApply(suggestion)}
          >
            {applied ? 'Applied' : 'Apply swap'}
          </Button>
        )}
      </div>
    </article>
  )
}
