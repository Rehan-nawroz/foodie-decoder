import {
  Fragment,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import {
  BookOpen,
  CircleCheck,
  CircleHelp,
  Info,
  PlayCircle,
  ShieldAlert,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import type { Status } from '../../shared/types'
import { confidenceLabel, confidenceLevel } from '../lib/format'

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

export function useTilt<T extends HTMLElement>(enabled = true) {
  const onPointerMove = (event: ReactPointerEvent<T>) => {
    if (!enabled || event.pointerType === 'touch') return
    const el = event.currentTarget
    const rect = el.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    el.style.setProperty('--spot-x', `${x}px`)
    el.style.setProperty('--spot-y', `${y}px`)
    el.style.setProperty('--tilt-y', `${((x / rect.width - 0.5) * 4).toFixed(2)}deg`)
    el.style.setProperty('--tilt-x', `${((0.5 - y / rect.height) * 4).toFixed(2)}deg`)
  }

  const onPointerLeave = (event: ReactPointerEvent<T>) => {
    const el = event.currentTarget
    el.style.setProperty('--spot-x', '50%')
    el.style.setProperty('--spot-y', '50%')
    el.style.setProperty('--tilt-x', '0deg')
    el.style.setProperty('--tilt-y', '0deg')
  }

  return { onPointerMove, onPointerLeave }
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'inverse'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  icon?: LucideIcon
  tourId?: string
}

const BUTTON_BASE =
  'btn3d inline-flex h-11 items-center justify-center gap-2 rounded-control text-sm font-semibold disabled:pointer-events-none disabled:opacity-50'

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'btn3d-black bg-ink px-5 text-white hover:bg-ink-soft',
  secondary: 'btn3d-white border border-ink bg-canvas px-5 text-ink hover:bg-mist',
  ghost: 'btn3d-ghost px-2.5 text-ink/75 hover:bg-mist hover:text-ink',
  danger: 'btn3d-danger bg-danger px-5 text-white',
  inverse: 'btn3d-inverse bg-white px-5 text-ink focus-visible:outline-white',
}

export function Button({
  variant = 'primary',
  icon: Icon,
  className,
  children,
  type = 'button',
  tourId,
  onPointerDown,
  onPointerMove,
  ...rest
}: ButtonProps) {
  const [ripple, setRipple] = useState<{ x: number; y: number; key: number } | null>(null)
  const rippleKey = useRef(0)

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    event.currentTarget.style.setProperty('--mx', `${event.clientX - rect.left}px`)
    event.currentTarget.style.setProperty('--my', `${event.clientY - rect.top}px`)
    onPointerMove?.(event)
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!rest.disabled) {
      const rect = event.currentTarget.getBoundingClientRect()
      rippleKey.current += 1
      setRipple({
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
        key: rippleKey.current,
      })
    }
    onPointerDown?.(event)
  }

  return (
    <button
      type={type}
      data-tour={tourId}
      className={cx(BUTTON_BASE, BUTTON_VARIANTS[variant], className)}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      {...rest}
    >
      <span className="btn-spot" aria-hidden="true" />
      <span className="btn-shine" aria-hidden="true" />
      {ripple && (
        <span
          key={ripple.key}
          className="btn-ripple"
          style={{ left: ripple.x, top: ripple.y }}
          onAnimationEnd={() => setRipple(null)}
          aria-hidden="true"
        />
      )}
      <span className="btn-label">
        {Icon && <Icon className="btn-icon h-4 w-4" aria-hidden="true" />}
        {children}
      </span>
    </button>
  )
}

export function Card({
  children,
  className,
  tilt = false,
}: {
  children: ReactNode
  className?: string
  tilt?: boolean
}) {
  const handlers = useTilt(tilt)
  return (
    <section
      className={cx('card3d rounded-card p-5 sm:p-6', tilt && 'card-tilt', className)}
      {...handlers}
    >
      {children}
    </section>
  )
}

export function Eyebrow({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <p
      className={cx(
        'inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink',
        className,
      )}
    >
      <span className="eyebrow-line h-0.5 w-5 rounded-full bg-accent" aria-hidden="true" />
      {children}
    </p>
  )
}

function HeaderArt({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <div className="header-art hidden lg:block" aria-hidden="true">
      <div className="art-slab art-slab-back" />
      <div className="art-slab art-slab-mid" />
      <div className="art-slab art-slab-front">
        <Icon className="h-10 w-10" strokeWidth={1.75} />
      </div>
      <span className="art-cube art-cube-a" />
      <span className="art-cube art-cube-b" />
      <span className="art-dot" />
    </div>
  )
}

export function PageHeader({
  eyebrow,
  title,
  description,
  art,
  children,
}: {
  eyebrow: string
  title: string
  description?: ReactNode
  art?: LucideIcon
  children?: ReactNode
}) {
  const words = title.trim().split(/\s+/)
  const stepMatch = eyebrow.match(/Step\s+(\d+)\s+of\s+(\d+)/i)
  const stepLabel = stepMatch ? stepMatch[1].padStart(2, '0') : null

  return (
    <header className="page-header relative mb-8 sm:mb-10">
      {stepLabel && (
        <span className="ghost-num hidden xl:block" aria-hidden="true">
          {stepLabel}
        </span>
      )}
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <Eyebrow>{eyebrow}</Eyebrow>
          <h1 className="page-title mt-3 text-balance text-[34px] font-extrabold leading-[1.02] tracking-[-0.045em] text-ink sm:text-[44px]">
            <span className="sr-only">{title}</span>
            <span aria-hidden="true">
              {words.map((word, index) => (
                <Fragment key={`${word}-${index}`}>
                  <span
                    className={cx(
                      'title-word',
                      index === words.length - 1 && 'title-word-last',
                    )}
                    style={{ '--i': index } as CSSProperties}
                  >
                    {word}
                  </span>
                  {index < words.length - 1 ? ' ' : null}
                </Fragment>
              ))}
            </span>
          </h1>
          {description && (
            <div className="page-desc mt-3 max-w-2xl text-[15px] leading-relaxed text-muted sm:text-[15.5px]">
              {description}
            </div>
          )}
        </div>
        {art && <HeaderArt icon={art} />}
      </div>
      {children}
    </header>
  )
}

export function SectionHeading({
  title,
  meta,
  className,
}: {
  title: ReactNode
  meta?: ReactNode
  className?: string
}) {
  return (
    <div className={cx('flex flex-wrap items-baseline justify-between gap-2', className)}>
      <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">{title}</h2>
      {meta && <p className="text-[12.5px] text-subtle tabular-nums">{meta}</p>}
    </div>
  )
}

export function QuickSteps({
  title = 'How this screen works',
  steps,
  onStartTour,
  className,
}: {
  title?: string
  steps: { title: string; detail: string }[]
  onStartTour?: () => void
  className?: string
}) {
  const handlers = useTilt(true)
  return (
    <section
      aria-label={title}
      className={cx('card3d card-tilt mb-6 rounded-card p-4 sm:p-5', className)}
      {...handlers}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink">
          <span className="eyebrow-line h-0.5 w-5 rounded-full bg-accent" aria-hidden="true" />
          {title}
        </p>
        {onStartTour && (
          <button
            type="button"
            onClick={onStartTour}
            className="inline-flex h-11 items-center gap-1.5 rounded-control px-2.5 text-[12.5px] font-semibold text-accent-dark transition-colors hover:bg-accent-soft"
          >
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
            Replay tutorial
          </button>
        )}
      </div>
      <ol className="mt-3 grid gap-2.5 sm:grid-cols-3">
        {steps.map((step, index) => (
          <li
            key={step.title}
            className="quick-step inset-panel flex gap-3 rounded-control border border-line bg-mist/70 px-3 py-2.5"
          >
            <span className="step-num" aria-hidden="true">
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold leading-snug text-ink">{step.title}</p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted">{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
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
        'badge3d inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ring-black/5',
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
        'badge3d inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ring-1 ring-inset ring-black/5',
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
      className="seg-track flex w-full flex-wrap justify-between gap-1 rounded-control border border-line bg-mist p-1 sm:inline-flex sm:w-auto sm:justify-start"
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
              'inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-[8px] px-2.5 text-[13px] font-semibold transition-all duration-150 sm:gap-2 sm:px-4 sm:text-sm',
              active
                ? 'slab3d-black-static'
                : 'tab3d-idle text-muted hover:text-ink',
            )}
          >
            {Icon && <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />}
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

type CalloutTone = 'info' | 'warn' | 'danger' | 'neutral' | 'ok'

const CALLOUT_STYLES: Record<CalloutTone, { box: string; icon: LucideIcon; iconClass: string }> = {
  info: {
    box: 'border-accent/30 bg-accent-soft/60 text-ink',
    icon: Info,
    iconClass: 'text-accent-dark',
  },
  warn: { box: 'border-warn/25 bg-warn-bg text-warn', icon: TriangleAlert, iconClass: 'text-warn' },
  danger: {
    box: 'border-danger/25 bg-danger-bg text-danger',
    icon: ShieldAlert,
    iconClass: 'text-danger',
  },
  neutral: { box: 'border-line bg-mist text-muted', icon: Info, iconClass: 'text-subtle' },
  ok: { box: 'border-ok/25 bg-ok-bg text-ok', icon: CircleCheck, iconClass: 'text-ok' },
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
        'rounded-xl border px-4 py-3.5 text-[13px] leading-relaxed',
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
  tone = 'default',
}: {
  onClick: () => void
  className?: string
  label?: string
  tone?: 'default' | 'on-dark'
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'inline-flex h-11 items-center gap-1.5 rounded-control px-2.5 text-[13px] font-medium transition-colors sm:text-sm',
        tone === 'on-dark'
          ? 'text-white/80 hover:bg-white/10 hover:text-white'
          : 'text-muted hover:bg-mist hover:text-ink',
        className,
      )}
    >
      <BookOpen className="h-4 w-4" aria-hidden="true" />
      {label}
    </button>
  )
}

export const inlineLinkClass =
  'font-medium text-accent underline decoration-accent/30 underline-offset-4 transition-colors hover:text-accent-dark hover:decoration-accent-dark'

export const inlineLinkOnDarkClass =
  'font-medium text-accent-light underline decoration-accent-light/40 underline-offset-4 transition-colors hover:text-white hover:decoration-white'

export const inputClass =
  'input3d h-11 w-full rounded-control border border-line-strong px-3.5 text-sm text-ink placeholder:text-subtle disabled:opacity-60'

export const labelClass = 'block text-[12.5px] font-medium text-ink'

export const helperClass = 'text-[12px] leading-relaxed text-subtle'
