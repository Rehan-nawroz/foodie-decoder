import type { CSSProperties } from 'react'
import type { Flag, Member, MemberVerdict, Status } from '../../shared/types'
import { allergenLabel, conditionLabel, formatInt, formatNumber, initials } from '../lib/format'
import { STATUS_STYLES, StatusBadge, cx, useTilt } from './ui'

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

function metricText(flag: Flag): string {
  if (!flag.metric) return ''
  const value = Number.isInteger(flag.metric.value)
    ? formatInt(flag.metric.value)
    : formatNumber(flag.metric.value)
  return `${flag.metric.label} — ${value} ${flag.metric.unit} per serving`
}

function flagHeading(flag: Flag): string {
  const label = flag.allergen ? allergenLabel(flag.allergen) : 'allergen'
  switch (flag.kind) {
    case 'allergy':
      return `${capitalize(label)} allergy${flag.ingredientName ? ` — ${flag.ingredientName}` : ''}`
    case 'traces':
      return `May contain ${label}${flag.ingredientName ? ` — ${flag.ingredientName}` : ''}`
    case 'lactose':
      return metricText(flag) || 'Lactose per serving'
    case 'diabetes':
      return metricText(flag) || 'Sugars and carbs'
    case 'hypertension':
      return metricText(flag) || 'Sodium per serving'
    case 'unknown':
      return flag.ingredientName
        ? `Could not verify ${flag.ingredientName}`
        : 'Could not verify an ingredient'
  }
}

function flagAction(flag: Flag, name: string): string {
  switch (flag.kind) {
    case 'allergy':
      return `Avoid this ingredient for ${name} — use a swap or pick another recipe.`
    case 'traces':
      return `Check the label or avoid it for ${name}.`
    case 'lactose':
      return `Try a smaller portion or a lactose-free swap for ${name}.`
    case 'diabetes':
      return `Check the portion size, or use a swap to lower sugars and carbs for ${name}.`
    case 'hypertension':
      return `Use a lower-sodium swap or a smaller portion for ${name}.`
    case 'unknown':
      return `Confirm the ingredient in Review or check the label before serving ${name}.`
  }
}

function nextStepText(name: string, status: Status): string {
  switch (status) {
    case 'DANGER':
      return `Do not serve this as-is to ${name}. Remove or swap the ingredient that triggered DANGER, or choose a different recipe.`
    case 'CAUTION':
      return `Serve a smaller portion or use a swap for ${name}, and check the label.`
    case 'UNKNOWN':
      return `Check the label or confirm the unverified ingredient before serving ${name}.`
    case 'OK':
      return `No known conflict for ${name} — still check the label.`
  }
}

export function MemberCard({
  verdict,
  member,
  tourId,
  index = 0,
}: {
  verdict: MemberVerdict
  member?: Member
  tourId?: string
  index?: number
}) {
  const style = STATUS_STYLES[verdict.status]
  const tilt = useTilt(true)
  const name = verdict.memberName || 'Household member'
  const metaParts: string[] = []
  if (member?.age !== undefined) metaParts.push(`Age ${member.age}`)
  metaParts.push(
    member && member.allergies.length > 0
      ? `Allergic to ${member.allergies.map(allergenLabel).join(', ')}`
      : 'No allergies listed',
  )
  metaParts.push(
    member && member.conditions.length > 0
      ? member.conditions.map(conditionLabel).join(', ')
      : 'No conditions listed',
  )

  return (
    <article
      data-tour={tourId}
      data-status={verdict.status}
      {...tilt}
      style={{ '--i': index } as CSSProperties}
      className={cx(
        'card3d card-tilt member-card rounded-card p-5 border-l-4 sm:p-6',
        style.leftBorder,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="avatar3d inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold tracking-wide"
            aria-hidden="true"
          >
            {initials(verdict.memberName)}
          </span>
          <div className="min-w-0">
            <h3 className="text-[15.5px] font-semibold tracking-tight text-ink">{name}</h3>
            <p className="mt-0.5 text-[12px] leading-relaxed text-subtle">{metaParts.join(' · ')}</p>
          </div>
        </div>
        <StatusBadge status={verdict.status} className="status-stamp shrink-0" />
      </div>

      <div className="inset-panel mt-4 rounded-control border border-line bg-mist/70 px-4 py-3.5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
          {verdict.status === 'OK'
            ? `What this means for ${name}`
            : `Why this is ${verdict.status} for ${name}`}
        </p>
        <p className="mt-1.5 text-[14.5px] font-semibold leading-relaxed text-ink">
          {verdict.summary}
        </p>

        {verdict.flags.length > 0 && (
          <ul className="mt-3 space-y-3 border-t border-line pt-3">
            {verdict.flags.map((flag, index) => {
              const flagStyle = STATUS_STYLES[flag.status]
              const Icon = flagStyle.icon
              return (
                <li
                  key={`${flag.kind}-${flag.ingredientId ?? 'recipe'}-${flag.allergen ?? index}`}
                  className="flag-row flex gap-2.5"
                  style={{ '--i': index } as CSSProperties}
                >
                  <Icon
                    className={cx('mt-0.5 h-4 w-4 shrink-0', flagStyle.iconClass)}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold leading-snug text-ink">
                      {flagHeading(flag)}
                    </p>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{flag.reason}</p>
                    <p className="mt-1 text-[12px] font-medium leading-relaxed text-ink">
                      {flagAction(flag, name)}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        {verdict.status !== 'OK' && (
          <p className="mt-3 border-t border-line pt-2.5 text-[12.5px] font-semibold leading-relaxed text-ink">
            What to do next: {nextStepText(name, verdict.status)}
          </p>
        )}
      </div>
    </article>
  )
}
