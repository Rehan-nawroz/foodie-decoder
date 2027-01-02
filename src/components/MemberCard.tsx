import type { Member, MemberVerdict } from '../../shared/types'
import { allergenLabel, conditionLabel, initials } from '../lib/format'
import { STATUS_STYLES, StatusBadge, cx } from './ui'

export function MemberCard({ verdict, member }: { verdict: MemberVerdict; member?: Member }) {
  const style = STATUS_STYLES[verdict.status]
  const metaParts: string[] = []
  if (member?.age !== undefined) metaParts.push(`Age ${member.age}`)
  metaParts.push(
    member && member.allergies.length > 0
      ? `Allergies: ${member.allergies.map(allergenLabel).join(', ')}`
      : 'No allergies listed',
  )
  metaParts.push(
    member && member.conditions.length > 0
      ? `Conditions: ${member.conditions.map(conditionLabel).join(', ')}`
      : 'No conditions listed',
  )

  return (
    <article
      className={cx(
        'card3d rounded-card p-5 border-l-4 sm:p-6',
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
            <h3 className="text-[15.5px] font-semibold tracking-tight text-ink">
              {verdict.memberName || 'Household member'}
            </h3>
            <p className="mt-0.5 text-[12px] leading-relaxed text-subtle">{metaParts.join(' · ')}</p>
          </div>
        </div>
        <StatusBadge status={verdict.status} className="shrink-0" />
      </div>

      <p className="mt-3.5 text-[14px] font-medium leading-relaxed text-ink">{verdict.summary}</p>

      {verdict.flags.length > 0 && (
        <ul className="mt-3.5 space-y-2.5 border-t border-line pt-3.5">
          {verdict.flags.map((flag, index) => {
            const flagStyle = STATUS_STYLES[flag.status]
            const Icon = flagStyle.icon
            return (
              <li
                key={`${flag.kind}-${flag.ingredientId ?? 'recipe'}-${flag.allergen ?? index}`}
                className="flex gap-2.5 text-[13px] leading-relaxed text-muted"
              >
                <Icon
                  className={cx('mt-0.5 h-4 w-4 shrink-0', flagStyle.iconClass)}
                  aria-hidden="true"
                />
                <span>{flag.reason}</span>
              </li>
            )
          })}
        </ul>
      )}
    </article>
  )
}
