import type { CSSProperties } from 'react'
import { CircleHelp, Trash2 } from 'lucide-react'
import type {
  CatalogItem,
  RecipeIngredient,
  ResolvedIngredient,
  Unit,
} from '../../shared/types'
import { UNITS } from '../../shared/types'
import {
  allergenLabel,
  formatGrams,
  formatInt,
  formatNumber,
  UNIT_LABELS,
} from '../lib/format'
import { ConfidencePill, cx, helperClass, inputClass, labelClass } from './ui'

export interface IngredientRowProps {
  index: number
  ingredient: RecipeIngredient
  resolved: ResolvedIngredient
  catalog: CatalogItem[]
  onChange: (patch: Partial<RecipeIngredient>) => void
  onRemove: () => void
}

function unresolvedMessages(resolved: ResolvedIngredient): string[] {
  const reasons = resolved.unresolvedReasons
  const messages: string[] = []
  if (reasons.includes('unmatched')) {
    messages.push(
      "We couldn't verify this ingredient — treat as may contain; check the label. Pick a catalog match or keep it UNKNOWN.",
    )
  }
  if (reasons.includes('user_marked')) {
    messages.push('Kept as UNKNOWN — treat as may contain; check the label.')
  }
  if (reasons.includes('missing_nutrition')) {
    messages.push('Nutrition data is incomplete for this item — it stays UNKNOWN.')
  }
  if (reasons.includes('unconvertible_unit')) {
    messages.push(
      "This unit can't be converted to grams — choose another unit or it stays UNKNOWN.",
    )
  }
  if (reasons.includes('low_confidence')) {
    messages.push(
      resolved.confidence < 0.5
        ? 'Low confidence — confirm this ingredient to treat it as verified, or it stays UNKNOWN.'
        : 'Low confidence — confirm this ingredient to clear the UNKNOWN flag, or it stays UNKNOWN.',
    )
  }
  return messages
}

export function IngredientRow({
  index,
  ingredient,
  resolved,
  catalog,
  onChange,
  onRemove,
}: IngredientRowProps) {
  const idBase = ingredient.id ?? `ing-${index + 1}`
  const nameId = `${idBase}-name`
  const qtyId = `${idBase}-qty`
  const unitId = `${idBase}-unit`
  const matchId = `${idBase}-match`
  const confirmId = `${idBase}-confirm`
  const nameInvalid = !ingredient.name.trim()
  const qtyInvalid =
    ingredient.qty !== null && (!Number.isFinite(ingredient.qty) || ingredient.qty <= 0)
  const qtyMissing = ingredient.qty === null && !['pinch', 'splash', 'to_taste'].includes(ingredient.unit)
  const needsConfirm = ingredient.confidence < 0.7
  const confirmRequired = ingredient.confidence < 0.5

  const matchValue =
    ingredient.unresolved === true
      ? '__unknown__'
      : (ingredient.catalogId ?? resolved.item?.id ?? '')

  const messages = resolved.unresolved ? unresolvedMessages(resolved) : []

  return (
    <article
      style={{ '--i': index } as CSSProperties}
      className={cx(
        'card3d ingredient-row rounded-card p-4 sm:p-5',
        resolved.unresolved ? 'border-line-strong bg-mist/70' : '',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
            Ingredient {index + 1}
          </p>
          {ingredient.raw ? (
            <p className="mt-0.5 break-words text-[12.5px] leading-relaxed text-subtle">
              &ldquo;{ingredient.raw}&rdquo;
            </p>
          ) : (
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-subtle">
              Added manually — no source text.
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <ConfidencePill confidence={resolved.confidence} />
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ingredient ${index + 1}${ingredient.name ? `, ${ingredient.name}` : ''}`}
            className="inline-flex h-11 w-11 items-center justify-center rounded-control text-subtle transition-colors hover:bg-danger-bg hover:text-danger"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_110px_140px]">
        <div className="col-span-2 sm:col-span-1">
          <label htmlFor={nameId} className={labelClass}>
            Ingredient name
          </label>
          <input
            id={nameId}
            type="text"
            list="catalog-options"
            autoComplete="off"
            value={ingredient.name}
            aria-invalid={nameInvalid || undefined}
            aria-describedby={nameInvalid ? `${nameId}-error` : undefined}
            onChange={(event) =>
              onChange({
                name: event.target.value,
                catalogId: undefined,
                unresolved: false,
                ...(ingredient.confidence < 0.7 ? { confirmed: false } : {}),
              })
            }
            placeholder="e.g. unsalted butter"
            className={cx(inputClass, nameInvalid && 'border-danger')}
          />
          {nameInvalid && (
            <p id={`${nameId}-error`} className="mt-1 text-[12px] text-danger">
              Add an ingredient name.
            </p>
          )}
        </div>

        <div>
          <label htmlFor={qtyId} className={labelClass}>
            Quantity
          </label>
          <input
            id={qtyId}
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={ingredient.qty === null ? '' : String(ingredient.qty)}
            aria-invalid={qtyInvalid || undefined}
            aria-describedby={
              qtyInvalid ? `${qtyId}-error` : qtyMissing ? `${qtyId}-hint` : undefined
            }
            onChange={(event) => {
              const raw = event.target.value
              if (raw.trim() === '') {
                onChange({ qty: null })
                return
              }
              const parsed = Number(raw)
              onChange({ qty: Number.isFinite(parsed) ? parsed : null })
            }}
            placeholder="1"
            className={cx(inputClass, 'tabular-nums', qtyInvalid && 'border-danger')}
          />
          {qtyInvalid && (
            <p id={`${qtyId}-error`} className="mt-1 text-[12px] text-danger">
              Enter a number above 0.
            </p>
          )}
          {!qtyInvalid && qtyMissing && (
            <p id={`${qtyId}-hint`} className="mt-1 text-[12px] text-warn">
              No quantity — row stays UNKNOWN.
            </p>
          )}
        </div>

        <div>
          <label htmlFor={unitId} className={labelClass}>
            Unit
          </label>
          <select
            id={unitId}
            value={ingredient.unit}
            onChange={(event) => onChange({ unit: event.target.value as Unit })}
            className={inputClass}
          >
            {UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {UNIT_LABELS[unit]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div>
          <label htmlFor={matchId} className={labelClass}>
            Food match
          </label>
          <select
            id={matchId}
            value={matchValue}
            onChange={(event) => {
              const value = event.target.value
              if (value === '') {
                onChange({ catalogId: undefined, unresolved: false })
                return
              }
              if (value === '__unknown__') {
                onChange({ catalogId: undefined, unresolved: true })
                return
              }
              const item = catalog.find((entry) => entry.id === value)
              if (!item) return
              onChange({
                catalogId: item.id,
                name: item.name,
                unresolved: false,
                confidence: 1,
                confirmed: true,
              })
            }}
            className={inputClass}
          >
            <option value="">Auto-match by name</option>
            <option value="__unknown__">Keep as UNKNOWN (no match)</option>
            {catalog.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        {needsConfirm && (
          <div className="sm:pb-1">
            <label htmlFor={confirmId} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-[13px] text-ink">
              <input
                id={confirmId}
                type="checkbox"
                checked={ingredient.confirmed === true}
                onChange={(event) => onChange({ confirmed: event.target.checked })}
                className="h-4 w-4 rounded border-line-strong accent-accent"
              />
              <span>
                Confirm this ingredient{' '}
                <span className={confirmRequired ? 'font-medium text-danger' : helperClass}>
                  {confirmRequired ? '(required)' : '(optional)'}
                </span>
              </span>
            </label>
          </div>
        )}
      </div>

      {resolved.item && resolved.per100g && (
        <div className="inset-panel mt-3.5 rounded-control border border-line bg-mist px-3.5 py-3 text-[12px] leading-relaxed">
          <p className="text-muted">
            Matched: <span className="font-medium text-ink">{resolved.item.name}</span>
            {' · '}
            {resolved.item.origin === 'off'
              ? 'Open Food Facts'
              : resolved.item.origin === 'fdc'
                ? 'USDA FoodData Central (online lookup)'
                : resolved.resolution === 'override'
                  ? 'documented override'
                  : 'USDA FoodData Central'}
          </p>
          {resolved.resolutionNote && (
            <p className="mt-0.5 break-words text-subtle">{resolved.resolutionNote}</p>
          )}
          <p className="mt-1 text-subtle">
            Allergens:{' '}
            <span
              className={
                resolved.allergens.length === 0 && resolved.item.allergensUnknown
                  ? 'font-medium text-warn'
                  : undefined
              }
            >
              {resolved.allergens.length > 0
                ? resolved.allergens.map(allergenLabel).join(', ')
                : resolved.item.allergensUnknown
                  ? 'not listed — check the label'
                  : 'none listed'}
            </span>
            {resolved.traces.length > 0 && (
              <> · May contain: {resolved.traces.map(allergenLabel).join(', ')}</>
            )}
          </p>
          <p className="mt-1 tabular-nums text-subtle">
            Per 100 g: {formatInt(resolved.per100g.energyKcal)} kcal ·{' '}
            {formatNumber(resolved.per100g.proteinG)} g protein ·{' '}
            {formatInt(resolved.per100g.sodiumMg)} mg sodium
            {resolved.grams !== null && (
              <> · this row ≈ {formatGrams(resolved.grams)}</>
            )}
          </p>
        </div>
      )}

      {messages.length > 0 && (
        <div className="inset-panel mt-3.5 rounded-control border border-unknown/25 bg-unknown-bg px-3.5 py-3 text-[12px] leading-relaxed text-unknown">
          <div className="flex gap-2">
            <CircleHelp className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Could not verify</p>
              {messages.map((message) => (
                <p key={message} className="mt-0.5">
                  {message}
                </p>
              ))}
            </div>
          </div>
        </div>
      )}
    </article>
  )
}
