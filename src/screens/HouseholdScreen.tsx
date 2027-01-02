import { useState, type ReactNode } from 'react'
import { ArrowRight, Check, Lock, Plus, Trash2, Users } from 'lucide-react'
import type { AllergenTag, BudgetPreset, Condition, Household, Member } from '../../shared/types'
import { CONDITIONS } from '../../shared/types'
import { allergenLabel, conditionLabel, initials } from '../lib/format'
import {
  ALLERGY_PICKER_TAGS,
  BUDGET_PRESETS,
  budgetPresetForAmount,
  newMember,
  toggleListValue,
  validateHouseholdProfile,
  type BudgetPresetOption,
} from '../lib/household'
import { DEMO_HOUSEHOLD } from '../lib/demo'
import { TRACK_LABEL } from '../../shared/constants'
import type { AppStore } from '../lib/store'
import {
  Button,
  Callout,
  Card,
  PageHeader,
  QuickSteps,
  cx,
  helperClass,
  inputClass,
  labelClass,
} from '../components/ui'
import { useTutorial } from '../components/Tutorial'

function ToggleChip({
  selected,
  onClick,
  children,
}: {
  selected: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cx(
        'inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium',
        selected ? 'slab3d-black' : 'slab3d text-muted hover:text-ink',
      )}
    >
      {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
      {children}
    </button>
  )
}

export function HouseholdScreen({ store }: { store: AppStore }) {
  const { household } = store
  const { startTour } = useTutorial()
  const [budgetText, setBudgetText] = useState(String(household.weeklyBudgetUsd))
  const [showErrors, setShowErrors] = useState(false)
  const errors = validateHouseholdProfile(household)
  const budgetInvalid = !Number.isFinite(household.weeklyBudgetUsd) || household.weeklyBudgetUsd <= 0

  const updateMember = (id: string, patch: Partial<Member>) => {
    store.updateHousehold({
      ...household,
      members: household.members.map((member) =>
        member.id === id ? { ...member, ...patch } : member,
      ),
    })
  }

  const handleAddMember = () => {
    store.updateHousehold({
      ...household,
      members: [...household.members, newMember(household.members)],
    })
  }

  const handleRemoveMember = (id: string) => {
    if (household.members.length <= 1) return
    store.updateHousehold({
      ...household,
      members: household.members.filter((member) => member.id !== id),
    })
  }

  const handleLoadDemo = () => {
    store.loadDemoHousehold()
    setBudgetText(String(DEMO_HOUSEHOLD.weeklyBudgetUsd))
    setShowErrors(false)
  }

  const handleBudgetChange = (raw: string) => {
    setBudgetText(raw)
    const parsed = Number(raw)
    if (raw.trim() !== '' && Number.isFinite(parsed) && parsed > 0) {
      const next: Household = {
        ...household,
        weeklyBudgetUsd: parsed,
        budgetPreset: budgetPresetForAmount(parsed),
      }
      store.updateHousehold(next)
    } else {
      store.updateHousehold({ ...household, weeklyBudgetUsd: 0, budgetPreset: 'custom' })
    }
  }

  const handlePreset = (preset: BudgetPresetOption) => {
    if (preset.amount !== null) {
      setBudgetText(String(preset.amount))
      const next: Household = {
        ...household,
        weeklyBudgetUsd: preset.amount,
        budgetPreset: preset.id as BudgetPreset,
      }
      store.updateHousehold(next)
    } else {
      store.updateHousehold({ ...household, budgetPreset: 'custom' })
    }
  }

  const handleContinue = () => {
    if (errors.length > 0) {
      setShowErrors(true)
      return
    }
    setShowErrors(false)
    store.goTo('input')
  }

  return (
    <div>
      <PageHeader
        eyebrow="Step 1 of 5"
        art={Users}
        title="Who are we cooking for?"
        description="Add each person you cook for, their allergies and conditions, and a weekly budget. Profiles stay on this device."
      >
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button variant="secondary" icon={Users} onClick={handleLoadDemo} tourId="load-demo">
            Load demo household
          </Button>
          <span className="text-[12.5px] leading-relaxed text-subtle">
            Alina, Ayesha, Bilal, Zara · $82/week · 4 members
          </span>
        </div>
      </PageHeader>

      <QuickSteps
        steps={[
          {
            title: 'Add your people',
            detail: 'Name each person you cook for. Age is optional.',
          },
          {
            title: 'Tap what applies',
            detail: 'Choose allergies and conditions, or load the demo family.',
          },
          {
            title: 'Set a budget and continue',
            detail: 'Pick a weekly budget preset, then press Continue to Input.',
          },
        ]}
        onStartTour={startTour}
      />

      <Callout tone="warn" title="Hackathon demo — use made-up details" className="mb-6">
        Foodie Decoder was built for {TRACK_LABEL}. Do not enter your real personal or health
        information — use the demo household or example names, ages, and conditions.
      </Callout>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">Household members</h2>
              <p className="mt-0.5 text-[12.5px] text-subtle tabular-nums">
                {household.members.length}{' '}
                {household.members.length === 1 ? 'member' : 'members'} · saved automatically
              </p>
            </div>
            <Button variant="secondary" icon={Plus} onClick={handleAddMember}>
              Add member
            </Button>
          </div>

          {showErrors && errors.length > 0 && (
            <Callout tone="danger" title="Fix these before continuing" className="mt-4">
              <ul className="list-disc space-y-1 pl-4">
                {errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </Callout>
          )}

          <div className="mt-4 space-y-4">
            {household.members.map((member, index) => {
              const nameId = `member-name-${member.id}`
              const ageId = `member-age-${member.id}`
              const nameInvalid = showErrors && !member.name.trim()
              return (
                <Card key={member.id} className="member-edit-card">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="avatar3d inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold tracking-wide"
                        aria-hidden="true"
                      >
                        {initials(member.name || `M${index + 1}`)}
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-[15px] font-semibold tracking-tight text-ink">
                          {member.name.trim() || `Member ${index + 1}`}
                        </h3>
                        <p className="mt-0.5 text-[12px] text-subtle">
                          {member.allergies.length === 0 && member.conditions.length === 0
                            ? 'No allergies or conditions listed'
                            : [
                                member.allergies.length > 0
                                  ? `${member.allergies.length} ${member.allergies.length === 1 ? 'allergy' : 'allergies'}`
                                  : null,
                                member.conditions.length > 0
                                  ? `${member.conditions.length} ${member.conditions.length === 1 ? 'condition' : 'conditions'}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(member.id)}
                      disabled={household.members.length <= 1}
                      aria-label={`Remove ${member.name.trim() || `member ${index + 1}`}`}
                      title={
                        household.members.length <= 1
                          ? 'Keep at least one member'
                          : 'Remove member'
                      }
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-subtle transition-colors hover:bg-danger-bg hover:text-danger disabled:pointer-events-none disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px]">
                    <div>
                      <label htmlFor={nameId} className={labelClass}>
                        Name
                      </label>
                      <input
                        id={nameId}
                        type="text"
                        value={member.name}
                        autoComplete="off"
                        placeholder="e.g. Ayesha"
                        aria-invalid={nameInvalid || undefined}
                        aria-describedby={nameInvalid ? `${nameId}-error` : undefined}
                        onChange={(event) => updateMember(member.id, { name: event.target.value })}
                        className={cx(inputClass, 'mt-1.5', nameInvalid && 'border-danger')}
                      />
                      {nameInvalid && (
                        <p id={`${nameId}-error`} className="mt-1 text-[12px] text-danger">
                          Member {index + 1} needs a name.
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor={ageId} className={labelClass}>
                        Age (optional)
                      </label>
                      <input
                        id={ageId}
                        type="number"
                        min="0"
                        max="120"
                        inputMode="numeric"
                        value={member.age === undefined ? '' : String(member.age)}
                        placeholder="—"
                        onChange={(event) => {
                          const raw = event.target.value
                          if (raw.trim() === '') {
                            updateMember(member.id, { age: undefined })
                            return
                          }
                          const parsed = Number(raw)
                          updateMember(member.id, {
                            age: Number.isFinite(parsed) ? parsed : undefined,
                          })
                        }}
                        className={cx(inputClass, 'mt-1.5 tabular-nums')}
                      />
                    </div>
                  </div>

                  <fieldset className="mt-4">
                    <legend className={labelClass}>Allergies</legend>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {ALLERGY_PICKER_TAGS.map((tag: AllergenTag) => (
                        <ToggleChip
                          key={tag}
                          selected={member.allergies.includes(tag)}
                          onClick={() =>
                            updateMember(member.id, {
                              allergies: toggleListValue(member.allergies, tag),
                            })
                          }
                        >
                          {allergenLabel(tag)}
                        </ToggleChip>
                      ))}
                    </div>
                    <p className={cx(helperClass, 'mt-2')}>
                      Milk allergy is not the same as lactose intolerance — select both only if both
                      apply.
                    </p>
                  </fieldset>

                  <fieldset className="mt-4">
                    <legend className={labelClass}>Conditions</legend>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {CONDITIONS.map((condition: Condition) => (
                        <ToggleChip
                          key={condition}
                          selected={member.conditions.includes(condition)}
                          onClick={() =>
                            updateMember(member.id, {
                              conditions: toggleListValue(member.conditions, condition),
                            })
                          }
                        >
                          {conditionLabel(condition)}
                        </ToggleChip>
                      ))}
                    </div>
                  </fieldset>
                </Card>
              )
            })}
          </div>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card>
            <h2 className="text-[15px] font-semibold tracking-tight text-ink">Weekly food budget</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-subtle">
              Used to put recipe cost in context. Budgets are not a spending target.
            </p>

            <div className="mt-4">
              <label htmlFor="weekly-budget" className={labelClass}>
                Weekly budget (USD)
              </label>
              <div className="relative mt-1.5">
                <span
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-subtle"
                  aria-hidden="true"
                >
                  $
                </span>
                <input
                  id="weekly-budget"
                  type="number"
                  min="0"
                  step="1"
                  inputMode="decimal"
                  value={budgetText}
                  aria-invalid={budgetInvalid || undefined}
                  aria-describedby={
                    budgetInvalid ? 'weekly-budget-error' : 'weekly-budget-hint'
                  }
                  onChange={(event) => handleBudgetChange(event.target.value)}
                  className={cx(
                    inputClass,
                    'pl-7 pr-20 tabular-nums',
                    budgetInvalid && 'border-danger',
                  )}
                />
                <span
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-subtle"
                  aria-hidden="true"
                >
                  USD / week
                </span>
              </div>
              {budgetInvalid && (
                <p id="weekly-budget-error" className="mt-1 text-[12px] text-danger">
                  Enter a weekly budget greater than $0.
                </p>
              )}
              <p id="weekly-budget-hint" className={cx(helperClass, 'mt-1')}>
                Presets are public averages: SNAP per person, SNAP per household, and the USDA
                Thrifty plan for a family of four.
              </p>
            </div>

            <div
              className="mt-4 grid grid-cols-2 gap-2"
              role="group"
              aria-label="Budget presets"
            >
              {BUDGET_PRESETS.map((preset) => {
                const selected = household.budgetPreset === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handlePreset(preset)}
                    className={cx(
                      'flex min-h-[68px] flex-col items-start justify-center rounded-control px-3.5 py-2.5 text-left',
                      selected ? 'slab3d-black' : 'slab3d',
                    )}
                  >
                    <span
                      className={cx(
                        'text-[12.5px] font-semibold',
                        selected ? 'text-white' : 'text-ink',
                      )}
                    >
                      {preset.label}
                    </span>
                    <span
                      className={cx(
                        'mt-0.5 text-[11.5px] tabular-nums',
                        selected ? 'text-white/70' : 'text-subtle',
                      )}
                    >
                      {preset.helper}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="inset-panel mt-4 flex gap-2.5 rounded-control border border-line bg-mist px-3.5 py-3 text-[12px] leading-relaxed text-subtle">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ink" aria-hidden="true" />
              <p>
                Profiles stay on this device. Saved in this browser only and never sent to a
                server.
              </p>
            </div>

            <Button
              className="mt-4 w-full"
              icon={ArrowRight}
              onClick={handleContinue}
              disabled={household.members.length === 0}
              tourId="continue-input"
            >
              Continue to Input
            </Button>
            <p className="mt-2 text-center text-[11.5px] text-subtle">
              Changes save automatically to this browser.
            </p>
          </Card>
        </aside>
      </div>
    </div>
  )
}
