import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ArrowRightLeft,
  Check,
  CircleAlert,
  Database,
  HeartPulse,
  ListChecks,
  Lock,
  ScanLine,
  ShieldAlert,
  Users,
  type LucideIcon,
} from 'lucide-react'
import {
  APP_NAME,
  APP_VERSION,
  DISCLAIMER,
  FDC_CITATION,
  OFF_ATTRIBUTION,
  TRACK_LABEL,
} from '../shared/constants'

type Health = { ok: boolean; name: string; version: string; time: string }

const screens: { n: string; title: string; body: string; icon: LucideIcon; phase: string }[] = [
  {
    n: '01',
    title: 'Household Profile',
    body: 'Members, allergies, conditions, and a weekly budget. Stored on this device only.',
    icon: Users,
    phase: 'Phase 2',
  },
  {
    n: '02',
    title: 'Input',
    body: 'Paste a link, upload a photo, or type a dish name. Paste-text and manual entry always work.',
    icon: ScanLine,
    phase: 'Phase 2',
  },
  {
    n: '03',
    title: 'Ingredient Review',
    body: 'Editable ingredients with quantity, confidence, and uncertainties. Fix anything before analysis.',
    icon: ListChecks,
    phase: 'Phase 2',
  },
  {
    n: '04',
    title: 'Verdict',
    body: 'Per-serving nutrition, per-member DANGER / CAUTION / UNKNOWN / OK flags, and cost per serving.',
    icon: HeartPulse,
    phase: 'Phase 2',
  },
  {
    n: '05',
    title: 'Swaps',
    body: 'Cheaper or allergen-removing swaps with cost delta and an added-allergen conflict check.',
    icon: ArrowRightLeft,
    phase: 'Phase 2',
  },
]

const guardrails: { title: string; body: string; icon: LucideIcon }[] = [
  {
    title: 'Never says “safe”',
    body: 'OK reads “No known conflict — still check the label.” Low confidence becomes UNKNOWN, never OK.',
    icon: ShieldAlert,
  },
  {
    title: 'Review is mandatory',
    body: 'The LLM only extracts ingredients into a fixed schema. It never decides allergies or verdicts.',
    icon: ListChecks,
  },
  {
    title: 'Private by design',
    body: 'Household health data stays in localStorage. Only recipe text, images, or links are sent for extraction.',
    icon: Lock,
  },
]

const statusChips: { label: string; className: string; dot: string }[] = [
  { label: 'DANGER', className: 'bg-danger-bg text-danger', dot: 'bg-danger' },
  { label: 'CAUTION', className: 'bg-warn-bg text-warn', dot: 'bg-warn' },
  { label: 'UNKNOWN', className: 'bg-unknown-bg text-unknown', dot: 'bg-unknown' },
  { label: 'OK', className: 'bg-ok-bg text-ok', dot: 'bg-ok' },
]

function App() {
  const [health, setHealth] = useState<Health | null>(null)
  const [healthError, setHealthError] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('bad status'))))
      .then((data: Health) => {
        if (!cancelled) setHealth(data)
      })
      .catch(() => {
        if (!cancelled) setHealthError(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const apiOnline = Boolean(health?.ok)

  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <a href="#top" className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="h-8 w-8 rounded-lg" />
            <span className="text-[17px] font-semibold tracking-tight text-ink">{APP_NAME}</span>
            <span className="ml-1 hidden rounded-full border border-line bg-mist px-2.5 py-0.5 text-[11px] font-medium text-muted sm:inline">
              Track 5
            </span>
          </a>
          <nav className="flex items-center gap-5 text-sm font-medium text-muted">
            <a href="#screens" className="hidden transition-colors hover:text-ink sm:inline">
              Screens
            </a>
            <a href="#guardrails" className="hidden transition-colors hover:text-ink sm:inline">
              Guardrails
            </a>
          </nav>
        </div>
      </header>

      <main id="top">
        <section className="hero-mesh relative overflow-hidden border-b border-line">
          <div className="grid-faint pointer-events-none absolute inset-0" aria-hidden="true" />
          <div className="relative mx-auto grid max-w-6xl gap-12 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">
                {TRACK_LABEL}
              </p>
              <h1 className="mt-4 max-w-2xl text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-5xl">
                Can she eat this — and can we afford it?
              </h1>
              <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-muted">
                Paste a TikTok or YouTube recipe link, upload a dish or label photo, or type a dish
                name. {APP_NAME} extracts the ingredients, computes per-serving nutrition, flags who
                in your household has a food conflict and why, compares cost to your weekly budget,
                and suggests a cheaper, safer swap.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <a
                  href="#screens"
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-5 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(10,37,64,0.12),0_8px_20px_-8px_rgba(99,91,255,0.55)] transition-all hover:-translate-y-px hover:bg-accent-dark"
                >
                  See the 5 screens
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
                <a
                  href="#guardrails"
                  className="inline-flex h-11 items-center rounded-lg border border-line-strong bg-canvas px-5 text-sm font-semibold text-ink transition-colors hover:border-ink/30 hover:bg-mist"
                >
                  Read the guardrails
                </a>
              </div>
              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-subtle">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
                  Deterministic rules engine
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
                  USDA FoodData Central + Open Food Facts
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
                  Works offline with cached demo recipes
                </span>
              </div>
            </div>

            <aside className="rounded-card border border-line bg-canvas p-6 shadow-card">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
                    Build status
                  </p>
                  <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink">
                    Phase 0 — Scaffold
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-ok/20 bg-ok-bg px-2.5 py-1 text-[11px] font-semibold text-ok">
                  <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden="true" />
                  Complete
                </span>
              </div>

              <dl className="mt-5 divide-y divide-line text-sm">
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-muted">API health</dt>
                  <dd className="inline-flex items-center gap-1.5 font-medium">
                    {apiOnline ? (
                      <>
                        <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden="true" />
                        <span className="text-ok">Online</span>
                      </>
                    ) : healthError ? (
                      <>
                        <CircleAlert className="h-3.5 w-3.5 text-warn" aria-hidden="true" />
                        <span className="text-warn">Start API with pnpm dev</span>
                      </>
                    ) : (
                      <span className="text-subtle">Checking…</span>
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-muted">Version</dt>
                  <dd className="font-mono text-[13px] text-ink">
                    v{health?.version ?? APP_VERSION}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-muted">Frontend</dt>
                  <dd className="text-ink">React · Vite · Tailwind</dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-muted">Backend</dt>
                  <dd className="text-ink">Node · Hono · TypeScript</dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-muted">Next up</dt>
                  <dd className="font-medium text-ink">Phase 1 — Catalog + engine</dd>
                </div>
              </dl>

              <div className="mt-5 rounded-xl border border-line bg-mist p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
                  Verdict statuses
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {statusChips.map((chip) => (
                    <span
                      key={chip.label}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold tracking-wide ${chip.className}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${chip.dot}`} aria-hidden="true" />
                      {chip.label}
                    </span>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        </section>

        <section id="screens" className="border-b border-line bg-canvas">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
            <div className="max-w-2xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">
                The flow
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-ink">
                Five screens. One question answered.
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-muted">
                No accounts, no database server, no AI making safety calls. Every extracted value is
                editable before the rules engine runs.
              </p>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {screens.map((screen) => {
                const Icon = screen.icon
                return (
                  <article
                    key={screen.n}
                    className="group rounded-card border border-line bg-canvas p-5 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-lift"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
                        <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                      </span>
                      <span className="font-mono text-[11px] font-medium text-subtle">
                        {screen.n} · {screen.phase}
                      </span>
                    </div>
                    <h3 className="mt-4 text-[15px] font-semibold tracking-tight text-ink">
                      {screen.title}
                    </h3>
                    <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{screen.body}</p>
                  </article>
                )
              })}
              <article className="rounded-card border border-dashed border-accent/40 bg-accent-soft/50 p-5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-canvas text-accent shadow-card">
                    <Database className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-[11px] font-medium text-accent">Phase 1 · Next</span>
                </div>
                <h3 className="mt-4 text-[15px] font-semibold tracking-tight text-ink">
                  Catalog + rules engine
                </h3>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">
                  ~120 ingredients with allergen and lactose tags, prewarmed FDC cache, a 50-item
                  price table, and 30+ golden tests before any AI touches the flow.
                </p>
              </article>
            </div>
          </div>
        </section>

        <section id="guardrails" className="border-b border-line bg-mist">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
            <div className="max-w-2xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">
                Guardrails
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.025em] text-ink">
                Built so a false “safe” can’t happen.
              </h2>
            </div>

            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {guardrails.map((item) => {
                const Icon = item.icon
                return (
                  <article
                    key={item.title}
                    className="rounded-card border border-line bg-canvas p-5 shadow-card"
                  >
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-mist text-ink">
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-[15px] font-semibold tracking-tight text-ink">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{item.body}</p>
                  </article>
                )
              })}
            </div>
          </div>
        </section>

        <section className="border-b border-line bg-canvas">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">
                Deterministic core
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.025em] text-ink">
                The LLM extracts. Code decides.
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-muted">
                Milk allergy blocks any dairy — including lactose-free milk. Lactose intolerance is
                dose-based (NIDDK: many people tolerate ~12 g lactose per sitting). Diabetes uses
                FDA’s 20% DV for added sugars (10 g) plus a labeled 3-carb-choice heuristic.
                Hypertension flags sodium at 460 mg per serving (FDA 20% DV). Anything unverified
                stays UNKNOWN.
              </p>
              <div className="mt-6 rounded-card border border-line bg-mist p-4 text-[13px] leading-relaxed text-muted">
                <p className="font-medium text-ink">OK copy</p>
                <p className="mt-1">“No known conflict — still check the label.”</p>
              </div>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">
                Data sources
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-[-0.025em] text-ink">
                Public, citable, attributed.
              </h2>
              <ul className="mt-5 space-y-3 text-[13.5px] leading-relaxed text-muted">
                <li className="rounded-card border border-line bg-canvas p-4 shadow-card">
                  <span className="font-semibold text-ink">USDA FoodData Central</span> — per-100 g
                  nutrition, public domain (CC0 1.0).
                </li>
                <li className="rounded-card border border-line bg-canvas p-4 shadow-card">
                  <span className="font-semibold text-ink">Open Food Facts (v3)</span> — packaged
                  product allergen tags and nutrition, ODbL.
                </li>
                <li className="rounded-card border border-line bg-canvas p-4 shadow-card">
                  <span className="font-semibold text-ink">FDA · NIDDK · ADA · USDA FNS</span> —
                  thresholds, lactose guidance, carb choices, and budget context.
                </li>
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-mist">
        <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
          <div className="flex flex-col gap-6 border-b border-line pb-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="max-w-xl">
              <div className="flex items-center gap-2">
                <img src="/favicon.svg" alt="" className="h-5 w-5 rounded" />
                <span className="text-sm font-semibold text-ink">{APP_NAME}</span>
              </div>
              <p className="mt-2 text-[12.5px] leading-relaxed text-subtle">{DISCLAIMER}</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-1 text-[11.5px] font-medium text-subtle">
              Local build · not published
            </span>
          </div>
          <div className="mt-5 space-y-1.5 text-[11.5px] leading-relaxed text-subtle">
            <p>{FDC_CITATION}</p>
            <p>{OFF_ATTRIBUTION}</p>
            <p>Apache-2.0 License · Built for HackTheCure 2026, Track 5 — Nutrition &amp; Food Security.</p>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default App
