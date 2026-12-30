import type { ButtonHTMLAttributes, KeyboardEvent, ReactNode } from 'react'
import {
  BookOpen,
  CircleCheck,
  CircleHelp,
  Info,
  ShieldAlert,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import type { Status } from '../../shared/types'
import { confidenceLabel, confidenceLevel } from '../lib/format'

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  icon?: LucideIcon
}

const BUTTON_BASE =
  'inline-flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-all disabled:pointer-events-none disabled:opacity-50'

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-accent px-5 text-white shadow-accent hover:-translate-y-px hover:bg-accent-dark',
  secondary: 'border border-line-strong bg-canvas px-5 text-ink hover:bg-mist',
  ghost: 'px-2 text-accent hover:text-accent-dark hover:underline hover:underline-offset-4',
  danger: 'bg-danger px-5 text-white hover:bg-danger/90',
}

export function Button({
  variant = 'primary',
  icon: Icon,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button type={type} className={cx(BUTTON_BASE, BUTTON_VARIANTS[variant], className)} {...rest}>
      {Icon && <Icon className="h-4 w-4" aria-hidden="true" />}
      {children}
    </button>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-card border border-line bg-canvas p-5 shadow-card', className)}>
      {children}
    </section>
  )
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">{children}</p>
  )
}

export function PageHeader({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string
  title: string
  description?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="mb-8">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-ink sm:text-[32px]">
        {title}
      </h1>
      {description && (
        <div className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">{description}</div>
      )}
      {children}
    </header>
  )
}

export const STATUS_STYLES: Record<
  Status,
  { badge: string; leftBorder: string; icon: LucideIcon; iconClass: string }
> = {
  DANGER: {
    badge: 'bg-danger-bg text-danger',
    leftBorder: 'border-l-danger',
    icon: ShieldAlert,
    iconClass: 'text-danger',
  },
  CAUTION: {
    badge: 'bg-warn-bg text-warn',
    leftBorder: 'border-l-warn',
    icon: TriangleAlert,
    iconClass: 'text-warn',
  },
  UNKNOWN: {
    badge: 'bg-unknown-bg text-unknown',
    leftBorder: 'border-l-unknown',
    icon: CircleHelp,
    iconClass: 'text-unknown',
  },
  OK: {
    badge: 'bg-ok-bg text-ok',
    leftBorder: 'border-l-ok',
    icon: CircleCheck,
    iconClass: 'text-ok',
  },
}

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const style = STATUS_STYLES[status]
  const Icon = style.icon
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold',
        style.badge,
        className,
      )}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {status}
    </span>
  )
}

export function ConfidencePill({
  confidence,
  className,
}: {
  confidence: number
  className?: string
}) {
  const level = confidenceLevel(confidence)
  const style =
    level === 'high'
      ? 'bg-ok-bg text-ok'
      : level === 'medium'
        ? 'bg-warn-bg text-warn'
        : 'bg-unknown-bg text-unknown'
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
        style,
        className,
      )}
    >
      {confidenceLabel(confidence)} · {confidence.toFixed(2)}
    </span>
  )
}

export interface TabItem {
  id: string
  label: string
  icon?: LucideIcon
}

export function SegmentedTabs({
  tabs,
  value,
  onChange,
  ariaLabel,
}: {
  tabs: TabItem[]
  value: string
  onChange: (id: string) => void
  ariaLabel: string
}) {
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((tab) => tab.id === value)
    let next = -1
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = tabs.length - 1
    if (next >= 0) {
      event.preventDefault()
      onChange(tabs[next].id)
      document.getElementById(`tab-${tabs[next].id}`)?.focus()
    }
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className="inline-flex flex-wrap gap-1 rounded-lg border border-line bg-mist p-1"
    >
      {tabs.map((tab) => {
        const active = tab.id === value
        const Icon = tab.icon
        return (
          <button
            key={tab.id}
            id={`tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`panel-${tab.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cx(
              'inline-flex h-11 items-center gap-2 rounded-md px-4 text-sm font-medium transition-colors',
              active ? 'bg-canvas text-ink shadow-card' : 'text-muted hover:text-ink',
            )}
          >
            {Icon && <Icon className="h-4 w-4" aria-hidden="true" />}
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

type CalloutTone = 'info' | 'warn' | 'danger' | 'neutral' | 'ok'

const CALLOUT_STYLES: Record<CalloutTone, { box: string; icon: LucideIcon; iconClass: string }> = {
  info: { box: 'border-accent/30 bg-accent-soft text-ink', icon: Info, iconClass: 'text-accent' },
  warn: { box: 'border-warn/30 bg-warn-bg text-warn', icon: TriangleAlert, iconClass: 'text-warn' },
  danger: { box: 'border-danger/30 bg-danger-bg text-danger', icon: ShieldAlert, iconClass: 'text-danger' },
  neutral: { box: 'border-line bg-mist text-muted', icon: Info, iconClass: 'text-subtle' },
  ok: { box: 'border-ok/30 bg-ok-bg text-ok', icon: CircleCheck, iconClass: 'text-ok' },
}

export function Callout({
  tone = 'info',
  title,
  children,
  action,
  className,
}: {
  tone?: CalloutTone
  title?: string
  children?: ReactNode
  action?: ReactNode
  className?: string
}) {
  const style = CALLOUT_STYLES[tone]
  const Icon = style.icon
  return (
    <div
      role={tone === 'danger' ? 'alert' : undefined}
      className={cx(
        'rounded-lg border px-4 py-3 text-[13px] leading-relaxed',
        style.box,
        className,
      )}
    >
      <div className="flex gap-2.5">
        <Icon className={cx('mt-0.5 h-4 w-4 shrink-0', style.iconClass)} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          {title && <p className="font-semibold">{title}</p>}
          {children && <div className={title ? 'mt-1' : undefined}>{children}</div>}
          {action && <div className="mt-2.5">{action}</div>}
        </div>
      </div>
    </div>
  )
}

export function SourcesLink({
  onClick,
  className,
  label = 'Sources',
}: {
  onClick: () => void
  className?: string
  label?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'inline-flex h-11 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted transition-colors hover:text-ink sm:text-sm',
        className,
      )}
    >
      <BookOpen className="h-4 w-4" aria-hidden="true" />
      {label}
    </button>
  )
}

export const inputClass =
  'h-11 w-full rounded-lg border border-line-strong bg-canvas px-3 text-sm text-ink placeholder:text-subtle/70 transition-colors focus:border-accent disabled:opacity-60'

export const labelClass = 'block text-[12.5px] font-medium text-muted'

export const helperClass = 'text-[12px] leading-relaxed text-subtle'
