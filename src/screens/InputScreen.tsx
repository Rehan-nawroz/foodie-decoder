import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import {
  ArrowRight,
  ClipboardPaste,
  Image as ImageIcon,
  Link2,
  Pencil,
  UtensilsCrossed,
} from 'lucide-react'
import { demoRecipes, findDemoRecipeByName } from '../lib/demo'
import { formatCurrency } from '../lib/format'
import { blankRecipe, recipeFromText } from '../lib/recipe'
import type { AppStore } from '../lib/store'
import {
  Button,
  Callout,
  Card,
  PageHeader,
  SegmentedTabs,
  cx,
  helperClass,
  inputClass,
  labelClass,
  type TabItem,
} from '../components/ui'

type InputTab = 'url' | 'image' | 'dish'

const TABS: TabItem[] = [
  { id: 'url', label: 'URL', icon: Link2 },
  { id: 'image', label: 'Image', icon: ImageIcon },
  { id: 'dish', label: 'Dish name', icon: UtensilsCrossed },
]

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const ALLOWED_URL_HOSTS = ['youtube.com', 'youtu.be', 'tiktok.com']

interface Notice {
  tone: 'info' | 'warn'
  text: string
}

function isAllowedUrlHost(hostname: string): boolean {
  const host = hostname.replace(/^www\./i, '').toLowerCase()
  return ALLOWED_URL_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function InputScreen({ store }: { store: AppStore }) {
  const [tab, setTab] = useState<InputTab>('url')
  const [urlValue, setUrlValue] = useState('')
  const [urlNotice, setUrlNotice] = useState<Notice | null>(null)
  const [dishValue, setDishValue] = useState('')
  const [dishNotice, setDishNotice] = useState<Notice | null>(null)
  const [imagePreview, setImagePreview] = useState<{ name: string; size: number; url: string } | null>(
    null,
  )
  const [imageError, setImageError] = useState<string | null>(null)
  const [imageNotice, setImageNotice] = useState<Notice | null>(null)
  const [pasteText, setPasteText] = useState('')
  const [pasteError, setPasteError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!imagePreview) return
    return () => URL.revokeObjectURL(imagePreview.url)
  }, [imagePreview])

  const demos = demoRecipes()
  const memberNames = store.household.members
    .map((member) => member.name.trim() || 'Unnamed')
    .join(', ')

  const handleExtractUrl = () => {
    const value = urlValue.trim()
    if (!value) {
      setUrlNotice({
        tone: 'warn',
        text: 'Paste a recipe link first, or paste the recipe text below instead.',
      })
      return
    }
    let parsed: URL
    try {
      parsed = new URL(value)
    } catch {
      setUrlNotice({
        tone: 'warn',
        text: "That doesn't look like a valid link. Paste the recipe text below instead.",
      })
      return
    }
    if (!isAllowedUrlHost(parsed.hostname)) {
      setUrlNotice({
        tone: 'warn',
        text: 'Only YouTube and TikTok links will be supported. Paste the recipe text below instead.',
      })
      return
    }
    setUrlNotice({
      tone: 'info',
      text: "Coming in Phase 3 — automatic link reading isn't wired up yet. Paste the recipe text below or pick a demo recipe; both work offline.",
    })
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    setImageNotice(null)
    if (!file) {
      setImagePreview(null)
      setImageError(null)
      return
    }
    if (!IMAGE_TYPES.includes(file.type)) {
      setImagePreview(null)
      setImageError('Unsupported image type — use JPG, PNG, or WebP, or paste the recipe text instead.')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImagePreview(null)
      setImageError('That file is too large (max 5 MB). Pick a smaller image or paste the recipe text instead.')
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setImageError(null)
    setImagePreview({ name: file.name, size: file.size, url: URL.createObjectURL(file) })
  }

  const handleReadImage = () => {
    if (!imagePreview) return
    setImageNotice({
      tone: 'info',
      text: "Coming in Phase 3 — image reading isn't wired up yet. Paste the recipe text below or enter ingredients manually instead.",
    })
  }

  const handleFindDish = () => {
    const query = dishValue.trim()
    if (!query) {
      setDishNotice({
        tone: 'warn',
        text: 'Type a dish name first, or pick a demo recipe below.',
      })
      return
    }
    const found = findDemoRecipeByName(query)
    if (found) {
      store.startRecipe(found)
      return
    }
    setDishNotice({
      tone: 'info',
      text: "No demo recipe matches that name yet. Typical-recipe lookup arrives in Phase 3 — paste the recipe text below or enter ingredients manually instead.",
    })
  }

  const handleParsePaste = () => {
    if (!pasteText.trim()) {
      setPasteError('Paste at least one ingredient line first, or enter ingredients manually.')
      return
    }
    const recipe = recipeFromText(pasteText)
    if (recipe.ingredients.length === 0) {
      setPasteError(
        "Couldn't find ingredient lines in that text. Try one ingredient per line (like \"1 cup milk\"), or enter ingredients manually.",
      )
      return
    }
    setPasteError(null)
    store.startRecipe(recipe)
  }

  return (
    <div>
      <PageHeader
        eyebrow="Step 2 of 5"
        title="Where's the recipe?"
        description="Paste a recipe link, upload a photo, or type a dish name. Paste-text and manual entry always work."
      >
        <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-subtle">
          <span>
            Cooking for {memberNames || 'your household'} ·{' '}
            <span className="tabular-nums">{formatCurrency(store.household.weeklyBudgetUsd)}</span>
            /week
          </span>
          <Button variant="ghost" onClick={() => store.goTo('household')}>
            Edit household
          </Button>
        </div>
      </PageHeader>

      <Card>
        <SegmentedTabs
          tabs={TABS}
          value={tab}
          onChange={(id) => setTab(id as InputTab)}
          ariaLabel="Recipe input method"
        />

        <div
          id={`panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          className="mt-5"
        >
          {tab === 'url' && (
            <div>
              <label htmlFor="recipe-url" className={labelClass}>
                Recipe link
              </label>
              <div className="mt-1.5 flex flex-col gap-3 sm:flex-row">
                <input
                  id="recipe-url"
                  type="url"
                  inputMode="url"
                  value={urlValue}
                  placeholder="https://www.youtube.com/watch?v=…"
                  aria-describedby="recipe-url-hint"
                  onChange={(event) => {
                    setUrlValue(event.target.value)
                    setUrlNotice(null)
                  }}
                  className={inputClass}
                />
                <Button
                  variant="secondary"
                  icon={ArrowRight}
                  onClick={handleExtractUrl}
                  className="shrink-0"
                >
                  Extract recipe
                </Button>
              </div>
              <p id="recipe-url-hint" className={cx(helperClass, 'mt-1.5')}>
                YouTube and TikTok links only. Automatic link reading arrives in Phase 3.
              </p>
              {urlNotice && (
                <Callout tone={urlNotice.tone} className="mt-3">
                  {urlNotice.text}
                </Callout>
              )}
            </div>
          )}

          {tab === 'image' && (
            <div>
              <label htmlFor="recipe-image" className={labelClass}>
                Recipe or label photo
              </label>
              <input
                ref={fileInputRef}
                id="recipe-image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-describedby="recipe-image-hint"
                onChange={handleFileChange}
                className="mt-1.5 block w-full cursor-pointer rounded-lg border border-line-strong bg-canvas text-sm text-muted file:mr-3 file:cursor-pointer file:rounded-l-lg file:border-0 file:border-r file:border-line file:bg-mist file:px-4 file:py-3 file:text-sm file:font-semibold file:text-ink hover:file:bg-accent-soft"
              />
              <p id="recipe-image-hint" className={cx(helperClass, 'mt-1.5')}>
                JPG, PNG, or WebP, up to 5 MB. Image reading arrives in Phase 3.
              </p>
              {imageError && (
                <Callout tone="warn" className="mt-3">
                  {imageError}
                </Callout>
              )}
              {imagePreview && (
                <div className="mt-4 rounded-lg border border-line bg-mist p-3">
                  <img
                    src={imagePreview.url}
                    alt="Selected recipe or label preview"
                    className="max-h-64 w-auto rounded-md border border-line"
                  />
                  <p className="mt-2 text-[12px] text-subtle">
                    {imagePreview.name} · {formatFileSize(imagePreview.size)}
                  </p>
                </div>
              )}
              <div className="mt-4">
                <Button
                  variant="secondary"
                  icon={ImageIcon}
                  disabled={!imagePreview}
                  onClick={handleReadImage}
                >
                  Read image
                </Button>
              </div>
              {imageNotice && (
                <Callout tone={imageNotice.tone} className="mt-3">
                  {imageNotice.text}
                </Callout>
              )}
            </div>
          )}

          {tab === 'dish' && (
            <div>
              <label htmlFor="dish-name" className={labelClass}>
                Dish name
              </label>
              <div className="mt-1.5 flex flex-col gap-3 sm:flex-row">
                <input
                  id="dish-name"
                  type="text"
                  value={dishValue}
                  placeholder="e.g. Chicken Tikka Masala"
                  aria-describedby="dish-name-hint"
                  onChange={(event) => {
                    setDishValue(event.target.value)
                    setDishNotice(null)
                  }}
                  className={inputClass}
                />
                <Button
                  variant="secondary"
                  icon={UtensilsCrossed}
                  onClick={handleFindDish}
                  className="shrink-0"
                >
                  Find a typical recipe
                </Button>
              </div>
              <p id="dish-name-hint" className={cx(helperClass, 'mt-1.5')}>
                In this build, dish names match the 3 demo recipes below. Typical-recipe lookup
                arrives in Phase 3.
              </p>
              {dishNotice && (
                <Callout tone={dishNotice.tone} className="mt-3">
                  {dishNotice.text}
                </Callout>
              )}
            </div>
          )}
        </div>
      </Card>

      <section className="mt-6 rounded-card border border-line bg-mist p-5 sm:p-6">
        <div className="flex items-start gap-2.5">
          <ClipboardPaste className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
          <div>
            <h2 className="text-[17px] font-semibold tracking-tight text-ink">Paste recipe text</h2>
            <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted">
              One ingredient per line works best. Fractions like 1/2 and ranges like 1–2 are
              supported. Servings default to 1 and can be edited on the next screen.
            </p>
          </div>
        </div>

        <div className="mt-4">
          <label htmlFor="paste-text" className={labelClass}>
            Recipe text
          </label>
          <textarea
            id="paste-text"
            rows={7}
            value={pasteText}
            placeholder={'2 tbsp butter\n1 cup tomato puree\n1/2 cup heavy cream\n2 cloves garlic\n1 tsp garam masala'}
            aria-describedby={pasteError ? 'paste-text-error' : undefined}
            onChange={(event) => {
              setPasteText(event.target.value)
              setPasteError(null)
            }}
            className="mt-1.5 w-full rounded-lg border border-line-strong bg-canvas px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-subtle/70 transition-colors focus:border-accent"
          />
          {pasteError && (
            <p id="paste-text-error" role="alert" className="mt-1.5 text-[12.5px] text-danger">
              {pasteError}
            </p>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button variant="secondary" icon={ClipboardPaste} onClick={handleParsePaste}>
            Parse ingredients
          </Button>
          <Button
            variant="ghost"
            icon={Pencil}
            onClick={() => store.startRecipe(blankRecipe())}
          >
            Enter ingredients manually
          </Button>
        </div>

        <div className="mt-6 border-t border-line pt-5">
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">Try a demo recipe</h2>
          <p className="mt-1 text-[12.5px] leading-relaxed text-subtle">
            All 3 demo recipes serve 4 and use cached USDA data.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {demos.map((recipe) => (
              <button
                key={recipe.dishName}
                type="button"
                onClick={() => store.startRecipe(recipe)}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-accent/25 bg-accent-soft px-4 text-[13px] text-accent-dark transition-colors hover:bg-accent/15"
              >
                <span className="font-semibold">{recipe.dishName}</span>
                <span className="text-[11.5px] text-accent-dark/80">
                  {recipe.servings} servings
                </span>
              </button>
            ))}
          </div>
        </div>

        <p className={cx(helperClass, 'mt-5')}>
          Demo recipes, pasted text, and manual entry work offline with cached data. Nothing about
          your household is sent to a server.
        </p>
      </section>
    </div>
  )
}
