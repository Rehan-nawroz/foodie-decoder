import { useEffect, useRef } from 'react'
import { ExternalLink, X } from 'lucide-react'
import { DISCLAIMER, FDC_CITATION, OFF_ATTRIBUTION } from '../../shared/constants'
import { Button, Eyebrow, inlineLinkClass } from './ui'

function ExternalLinkRow({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`inline-flex items-center gap-1 text-[13px] ${inlineLinkClass}`}
    >
      {label}
      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
    </a>
  )
}

export function SourcesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const dialog = dialogRef.current
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialog?.focus()

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key !== 'Tab' || !dialog) return
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (focusable.length === 0) {
        event.preventDefault()
        dialog.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (event.shiftKey) {
        if (active === first || active === dialog || !dialog.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (active === last || active === dialog || !dialog.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus?.()
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="modal-scrim backdrop-enter fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-ink/60 p-4 backdrop-blur-sm sm:p-8"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sources-title"
        tabIndex={-1}
        className="card3d card3d-accent modal-enter relative z-50 my-4 w-full max-w-2xl rounded-card p-6 focus:outline-none sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <Eyebrow>Sources &amp; method</Eyebrow>
            <h2
              id="sources-title"
              className="mt-2.5 text-[22px] font-semibold leading-[1.15] tracking-[-0.025em] text-ink sm:text-[26px]"
            >
              Where the numbers come from
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sources"
            className="modal-close slab3d inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 divide-y divide-line text-[13px] leading-relaxed text-muted">
          <section className="py-4 first:pt-0">
            <h3 className="text-[15px] font-semibold text-ink">USDA FoodData Central</h3>
            <p className="mt-1">{FDC_CITATION}</p>
            <p className="mt-1">
              Per-100 g nutrition values come from the prewarmed FoodData Central cache (public domain,
              CC0 1.0). Items without complete FDC data use documented label or estimate overrides.
              Online lookup for ingredients outside the local catalog also uses FoodData Central;
              allergen data for those online matches stays unverified.
            </p>
            <div className="mt-1.5">
              <ExternalLinkRow href="https://fdc.nal.usda.gov/" label="fdc.nal.usda.gov" />
            </div>
          </section>

          <section className="py-4">
            <h3 className="text-[15px] font-semibold text-ink">Open Food Facts</h3>
            <p className="mt-1">{OFF_ATTRIBUTION}</p>
            <p className="mt-1">
              Packaged-product allergen tags, traces, and per-100 g nutrition come from Open Food
              Facts API v3 barcode lookups under the Open Database License (ODbL). Missing allergen
              tags stay UNKNOWN — always check the label.
            </p>
            <div className="mt-1.5">
              <ExternalLinkRow
                href="https://world.openfoodfacts.org/terms-of-use"
                label="Open Food Facts terms of use"
              />
            </div>
          </section>

          <section className="py-4">
            <h3 className="text-[15px] font-semibold text-ink">Screening thresholds</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              <li>
                FDA Daily Values: added sugars 50 g, sodium 2,300 mg, carbs 275 g, fiber 28 g,
                protein 50 g, fat 78 g, saturated fat 20 g; 20% DV marks a high value per serving.
                <div className="mt-1">
                  <ExternalLinkRow
                    href="https://www.fda.gov/food/nutrition-facts-label/daily-value-nutrition-and-supplement-facts-labels"
                    label="FDA Daily Value reference"
                  />
                </div>
              </li>
              <li>
                NIDDK lactose intolerance guidance: many people tolerate about 12 g lactose per
                sitting (about 1 cup of milk).
                <div className="mt-1">
                  <ExternalLinkRow
                    href="https://www.niddk.nih.gov/health-information/digestive-diseases/lactose-intolerance/eating-diet-nutrition"
                    label="NIDDK lactose intolerance"
                  />
                </div>
              </li>
              <li>
                ADA carb counting: 15 g carbohydrate = 1 carb choice; the 45 g per-serving flag is a
                labeled heuristic, not a per-meal prescription.
                <div className="mt-1">
                  <ExternalLinkRow
                    href="https://diabetes.org/food-nutrition/understanding-carbs/carb-counting-and-diabetes"
                    label="ADA carb counting"
                  />
                </div>
              </li>
              <li>
                USDA FNS Thrifty Food Plan (Oct 2026, ≈ $237/week for a family of 4) and SNAP
                average benefits (≈ $44/week per person, ≈ $82/week per household).
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                  <ExternalLinkRow
                    href="https://fns-prod.azureedge.us/sites/default/files/resource-files/CostofFoodOct2026Thrifty.pdf"
                    label="Thrifty Food Plan"
                  />
                  <ExternalLinkRow
                    href="https://fns-prod.azureedge.us/sites/default/files/resource-files/snap-4fymonthly-5.pdf"
                    label="SNAP averages"
                  />
                </div>
              </li>
            </ul>
          </section>

          <section className="py-4">
            <h3 className="text-[15px] font-semibold text-ink">Prices</h3>
            <p className="mt-1">
              Estimated from USDA ERS/BLS U.S. average retail prices, November 2026 (anchors for
              eggs, milk, bread, ground beef, chicken breast, and bananas), with supermarket
              estimates for other items. Actual shelf prices vary by store and region.
            </p>
            <div className="mt-1.5">
              <ExternalLinkRow
                href="https://www.ers.usda.gov/media/6476/price-index-data.csv"
                label="USDA ERS price index data"
              />
            </div>
          </section>

          <section className="py-4 last:pb-0">
            <h3 className="text-[15px] font-semibold text-ink">Disclaimer</h3>
            <p className="mt-1">{DISCLAIMER}</p>
          </section>
        </div>

        <div className="mt-6 flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  )
}
