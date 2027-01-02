import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ClipboardPaste,
  Image as ImageIcon,
  Link2,
  Pencil,
  ScanLine,
  UtensilsCrossed,
} from 'lucide-react'
import { OFF_ATTRIBUTION } from '../../shared/constants'
import type { ExtractSuccess } from '../../shared/api'
import type { Recipe } from '../../shared/types'
import { LoadingStages } from '../components/LoadingStages'
import {
  ApiError,
  extractRecipeApi,
  isLabelResponse,
  lookupProductApi,
  mapExtractedRecipeToRecipe,
} from '../lib/api'
import { demoRecipes, findDemoRecipeByName } from '../lib/demo'
import { formatCurrency } from '../lib/format'
import { blankRecipe, recipeFromText } from '../lib/recipe'
import type { AppStore } from '../lib/store'
import { useTutorial } from '../components/Tutorial'
import {
  Button,
  Callout,
  Card,
  PageHeader,
  QuickSteps,
  SegmentedTabs,
  cx,
  helperClass,
  inlineLinkClass,
  inputClass,
  labelClass,
  type TabItem,
} from '../components/ui'

type InputTab = 'url' | 'image' | 'dish'
type BusyKind = 'url' | 'image' | 'dish' | 'barcode' | 'paste'

interface ErrorInfo {
  message: string
  partialText?: string
}

interface ImagePreview {
  name: string
  size: number
  url: string
  file: File
}

const TABS: TabItem[] = [
  { id: 'url', label: 'URL', icon: Link2 },
  { id: 'image', label: 'Image', icon: ImageIcon },
  { id: 'dish', label: 'Dish name', icon: UtensilsCrossed },
]

const STAGES: Record<BusyKind, string[]> = {
  url: ['Fetching video info…', 'Reading text…', 'Extracting ingredients…'],
  image: ['Reading the image…', 'Extracting ingredients…'],
  dish: ['Asking for a typical recipe…', 'Extracting ingredients…'],
  barcode: ['Looking up barcode…'],
  paste: ['Parsing text…', 'Extracting ingredients…'],
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const ALLOWED_URL_HOSTS = ['youtube.com', 'youtu.be', 'tiktok.com']

function isAllowedUrlHost(hostname: string): boolean {
  const host = hostname.replace(/^www\./i, '').toLowerCase()
  return ALLOWED_URL_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Could not read the selected file'))
    reader.readAsDataURL(file)
  })
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  return new ApiError(
    'REQUEST_FAILED',
    "Something went wrong. Paste the recipe text instead.",
    0,
    'paste',
  )
}

function recipeFromExtractResult(
  result: ExtractSuccess,
  source: Recipe['source'],
  fallbackDish: string,
): Recipe {
  const recipe = mapExtractedRecipeToRecipe(result.recipe, source, fallbackDish)
  const warnings = result.meta.warnings.filter(
    (warning) => !recipe.uncertainties.includes(warning),
  )
  return { ...recipe, uncertainties: [...recipe.uncertainties, ...warnings] }
}

function ExtractErrorCard({
  error,
  onPasteInstead,
  extra,
}: {
  error: ErrorInfo
  onPasteInstead: () => void
  extra?: ReactNode
}) {
  return (
    <Callout
      tone="warn"
      title="Couldn't finish that automatically"
      className="mt-3"
      action={
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={ClipboardPaste} onClick={onPasteInstead}>
            Paste recipe text instead
          </Button>
          {extra}
        </div>
      }
    >
      <p>{error.message}</p>
    </Callout>
  )
}

export function InputScreen({ store }: { store: AppStore }) {
  const { startTour } = useTutorial()
  const [tab, setTab] = useState<InputTab>('url')
  const [busy, setBusy] = useState<BusyKind | null>(null)
  const [stageIndex, setStageIndex] = useState(0)
  const [urlValue, setUrlValue] = useState('')
  const [urlError, setUrlError] = useState<ErrorInfo | null>(null)
  const [dishValue, setDishValue] = useState('')
  const [dishError, setDishError] = useState<ErrorInfo | null>(null)
  const [imagePreview, setImagePreview] = useState<ImagePreview | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const [imageErrorCard, setImageErrorCard] = useState<ErrorInfo | null>(null)
  const [labelResult, setLabelResult] = useState<{ text: string; message?: string } | null>(null)
  const [barcodeValue, setBarcodeValue] = useState('')
  const [barcodeError, setBarcodeError] = useState<string | null>(null)
  const [pasteText, setPasteText] = useState('')
  const [pasteError, setPasteError] = useState<string | null>(null)
  const [pasteNotice, setPasteNotice] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pasteRef = useRef<HTMLTextAreaElement>(null)
  const pastePanelRef = useRef<HTMLElement>(null)
  const barcodeRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!imagePreview) return
    return () => URL.revokeObjectURL(imagePreview.url)
  }, [imagePreview])

  useEffect(() => {
    if (!busy) {
      setStageIndex(0)
      return
    }
    setStageIndex(0)
    const timers = [
      setTimeout(() => setStageIndex(1), 2200),
      setTimeout(() => setStageIndex(2), 4500),
    ]
    return () => timers.forEach((timer) => clearTimeout(timer))
  }, [busy])

  const demos = demoRecipes()
  const memberNames = store.household.members
    .map((member) => member.name.trim() || 'Unnamed')
    .join(', ')

  const focusPaste = (partialText?: string) => {
    if (partialText !== undefined) {
      setPasteText(partialText)
      setPasteError(null)
      setPasteNotice(
        partialText.trim()
          ? 'We prefilled what we could read — add the rest and parse again.'
          : 'Paste the recipe text here and parse again.',
      )
    } else {
      setPasteNotice('Paste the recipe text here and parse again.')
    }
    requestAnimationFrame(() => {
      pastePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      pasteRef.current?.focus({ preventScroll: true })
    })
  }

  const handleExtractUrl = async () => {
    if (busy) return
    const value = urlValue.trim()
    if (!value) {
      setUrlError({
        message: 'Paste a recipe link first, or paste the recipe text below instead.',
      })
      return
    }
    let parsed: URL
    try {
      parsed = new URL(value)
    } catch {
      setUrlError({
        message: "That doesn't look like a valid link. Paste the recipe text below instead.",
      })
      return
    }
    if (!isAllowedUrlHost(parsed.hostname)) {
      setUrlError({
        message: 'Only YouTube and TikTok links are supported. Paste the recipe text below instead.',
      })
      return
    }
    setUrlError(null)
    setBusy('url')
    try {
      const result = await extractRecipeApi({ type: 'url', url: value })
      if (isLabelResponse(result)) {
        setUrlError({
          message: "Couldn't read a recipe from that link. Paste the recipe text instead.",
        })
        return
      }
      const recipe = recipeFromExtractResult(result, 'url', result.meta.title || 'Video recipe')
      store.startRecipe(recipe)
    } catch (error) {
      const apiError = toApiError(error)
      setUrlError({ message: apiError.message, partialText: apiError.partialText })
    } finally {
      setBusy(null)
    }
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    setLabelResult(null)
    setImageErrorCard(null)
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
    setImagePreview({
      name: file.name,
      size: file.size,
      url: URL.createObjectURL(file),
      file,
    })
  }

  const handleReadImage = async () => {
    if (!imagePreview || busy) return
    setImageErrorCard(null)
    setLabelResult(null)
    setBusy('image')
    try {
      const dataUrl = await fileToDataUrl(imagePreview.file)
      const result = await extractRecipeApi({
        type: 'image',
        imageBase64: dataUrl,
        imageMime: imagePreview.file.type,
      })
      if (isLabelResponse(result)) {
        setLabelResult({
          text: result.labelText,
          message: result.meta.warnings[0],
        })
        return
      }
      const recipe = recipeFromExtractResult(result, 'image', 'Recipe from image')
      store.startRecipe(recipe)
    } catch (error) {
      const apiError = toApiError(error)
      setImageErrorCard({ message: apiError.message, partialText: apiError.partialText })
    } finally {
      setBusy(null)
    }
  }

  const handleBarcode = async () => {
    if (busy) return
    const barcode = barcodeValue.trim()
    if (!/^\d{8,14}$/.test(barcode)) {
      setBarcodeError('Enter a barcode with 8 to 14 digits.')
      return
    }
    setBarcodeError(null)
    setBusy('barcode')
    try {
      const response = await lookupProductApi(barcode)
      if (response.found) {
        store.startPackagedProduct(response.product)
        return
      }
      setBarcodeError(
        'Product not found in Open Food Facts. Check the barcode, or enter the ingredients manually.',
      )
    } catch (error) {
      setBarcodeError(toApiError(error).message)
    } finally {
      setBusy(null)
    }
  }

  const handleFindDish = async () => {
    if (busy) return
    const query = dishValue.trim()
    if (!query) {
      setDishError({
        message: 'Type a dish name first, or pick a demo recipe below.',
      })
      return
    }
    setDishError(null)
    setBusy('dish')
    try {
      const result = await extractRecipeApi({ type: 'dish', dishName: query })
      if (isLabelResponse(result)) {
        setDishError({
          message: 'No typical recipe available for that dish yet. Paste the recipe text instead.',
        })
        return
      }
      const recipe = recipeFromExtractResult(result, 'dish', query)
      store.startRecipe(recipe)
    } catch (error) {
      const localDemo = findDemoRecipeByName(query)
      if (localDemo) {
        store.startRecipe(localDemo)
        return
      }
      const apiError = toApiError(error)
      setDishError({ message: apiError.message, partialText: apiError.partialText })
    } finally {
      setBusy(null)
    }
  }

  const handleParsePaste = async () => {
    if (busy) return
    const text = pasteText.trim()
    if (!text) {
      setPasteError('Paste at least one ingredient line first, or enter ingredients manually.')
      return
    }
    setPasteError(null)
    setPasteNotice(null)
    const localRecipe = recipeFromText(pasteText)
    const needsServer =
      localRecipe.ingredients.length < 2 ||
      localRecipe.ingredients.some((ingredient) => ingredient.confidence < 0.6)
    if (!needsServer) {
      store.startRecipe(localRecipe)
      return
    }
    setBusy('paste')
    try {
      const result = await extractRecipeApi({ type: 'text', text: pasteText })
      if (isLabelResponse(result)) {
        if (localRecipe.ingredients.length > 0) {
          store.startRecipe(localRecipe)
          return
        }
        throw new ApiError(
          'EXTRACTION_FAILED',
          "Couldn't find ingredient lines in that text. Try one ingredient per line, or enter them manually.",
          422,
          'paste',
        )
      }
      store.startRecipe(recipeFromExtractResult(result, 'paste', 'Pasted recipe'))
    } catch (error) {
      if (localRecipe.ingredients.length > 0) {
        store.startRecipe(localRecipe)
        return
      }
      setPasteError(toApiError(error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Step 2 of 5"
        art={Link2}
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

      <QuickSteps
        steps={[
          {
            title: 'Choose how to add the recipe',
            detail: 'Link, photo, or dish name. Or paste recipe text below.',
          },
          {
            title: 'Fix anything on the next screen',
            detail: 'Ingredients are always editable before analysis.',
          },
          {
            title: 'No recipe handy?',
            detail: 'Tap a demo recipe to see the whole flow in one click.',
          },
        ]}
        onStartTour={startTour}
      />

      <Card>
        <SegmentedTabs
          tabs={TABS}
          value={tab}
          onChange={(id) => setTab(id as InputTab)}
          ariaLabel="Recipe input method"
        />

        <div
          key={tab}
          id={`panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          aria-busy={busy !== null}
          className="tab-panel-enter mt-5"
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
                    setUrlError(null)
                  }}
                  className={inputClass}
                />
                <Button
                  variant="primary"
                  icon={ArrowRight}
                  onClick={handleExtractUrl}
                  disabled={busy !== null}
                  className="shrink-0"
                >
                  {busy === 'url' ? 'Extracting…' : 'Extract recipe'}
                </Button>
              </div>
              <p id="recipe-url-hint" className={cx(helperClass, 'mt-1.5')}>
                YouTube and TikTok links only. Reads the title and description, then extracts
                ingredients; paste text always works.
              </p>
              {busy === 'url' && (
                <LoadingStages stages={STAGES.url} activeIndex={stageIndex} />
              )}
              {urlError && (
                <ExtractErrorCard
                  error={urlError}
                  onPasteInstead={() => focusPaste(urlError.partialText)}
                />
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
                className="input3d mt-1.5 block w-full cursor-pointer rounded-control border border-line-strong text-sm text-muted file:mr-3 file:cursor-pointer file:rounded-l-[9px] file:border-0 file:border-r file:border-line file:bg-ink file:px-4 file:py-3 file:text-sm file:font-semibold file:text-white file:transition-colors hover:file:bg-accent-dark"
              />
              <p id="recipe-image-hint" className={cx(helperClass, 'mt-1.5')}>
                JPG, PNG, or WebP, up to 5 MB. Reads text with OCR, then extracts ingredients;
                paste text always works.
              </p>
              {imageError && (
                <Callout tone="warn" className="mt-3">
                  {imageError}
                </Callout>
              )}
              {imagePreview && (
                <div className="inset-panel mt-4 rounded-control border border-line bg-mist p-3.5">
                  <img
                    src={imagePreview.url}
                    alt="Selected recipe or label preview"
                    className="max-h-64 w-auto rounded-[8px] border border-line"
                  />
                  <p className="mt-2 text-[12px] text-subtle">
                    {imagePreview.name} · {formatFileSize(imagePreview.size)}
                  </p>
                </div>
              )}
              <div className="mt-4">
                <Button
                  variant="primary"
                  icon={ImageIcon}
                  disabled={!imagePreview || busy !== null}
                  onClick={handleReadImage}
                >
                  {busy === 'image' ? 'Reading image…' : 'Read image'}
                </Button>
              </div>
              {busy === 'image' && (
                <LoadingStages stages={STAGES.image} activeIndex={stageIndex} />
              )}
              {imageErrorCard && (
                <ExtractErrorCard
                  error={imageErrorCard}
                  onPasteInstead={() => focusPaste(imageErrorCard.partialText)}
                  extra={
                    <Button
                      variant="ghost"
                      icon={Pencil}
                      onClick={() => store.startRecipe(blankRecipe())}
                    >
                      Enter ingredients manually
                    </Button>
                  }
                />
              )}
              {labelResult && (
                <Callout
                  tone="info"
                  title="This looks like a nutrition label"
                  className="mt-3"
                  action={
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        icon={ScanLine}
                        onClick={() => {
                          barcodeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                          barcodeRef.current?.focus({ preventScroll: true })
                        }}
                      >
                        Enter barcode below
                      </Button>
                      <Button
                        variant="ghost"
                        icon={ClipboardPaste}
                        onClick={() => {
                          focusPaste(labelResult.text)
                          setLabelResult(null)
                        }}
                      >
                        Use text as recipe draft
                      </Button>
                    </div>
                  }
                >
                  <p>
                    {labelResult.message ??
                      'Enter the barcode for exact product data, or paste the text as a recipe.'}
                  </p>
                  <pre className="inset-panel mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-control border border-line bg-canvas px-3.5 py-2.5 text-[12px] leading-relaxed text-muted">
                    {labelResult.text}
                  </pre>
                </Callout>
              )}

              <div className="mt-6 border-t border-line pt-5">
                <h3 className="text-[16px] font-semibold tracking-tight text-ink">
                  Or use a packaged product barcode
                </h3>
                <p className={cx(helperClass, 'mt-1')}>
                  Adds one packaged product with Open Food Facts allergen tags, traces, and per-100
                  g nutrition. Check the label.
                </p>
                <label htmlFor="barcode" className={cx(labelClass, 'mt-3')}>
                  Barcode
                </label>
                <div className="mt-1.5 flex flex-col gap-3 sm:flex-row">
                  <input
                    ref={barcodeRef}
                    id="barcode"
                    type="text"
                    inputMode="numeric"
                    maxLength={14}
                    value={barcodeValue}
                    placeholder="e.g. 3017620422003"
                    aria-describedby="barcode-hint"
                    onChange={(event) => {
                      setBarcodeValue(event.target.value.replace(/[^\d]/g, ''))
                      setBarcodeError(null)
                    }}
                    className={cx(inputClass, 'tabular-nums')}
                  />
                  <Button
                    variant="secondary"
                    icon={ScanLine}
                    onClick={handleBarcode}
                    disabled={busy !== null}
                    className="shrink-0"
                  >
                    {busy === 'barcode' ? 'Looking up…' : 'Use packaged product'}
                  </Button>
                </div>
                <p id="barcode-hint" className={cx(helperClass, 'mt-1.5')}>
                  8 to 14 digits. Packaged products are added as a single ingredient you can edit in
                  Review.
                </p>
                {busy === 'barcode' && (
                  <LoadingStages stages={STAGES.barcode} activeIndex={0} />
                )}
                {barcodeError && (
                  <Callout
                    tone="warn"
                    className="mt-3"
                    action={
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          icon={Pencil}
                          onClick={() => store.startRecipe(blankRecipe())}
                        >
                          Enter ingredients manually
                        </Button>
                        <Button
                          variant="ghost"
                          icon={ClipboardPaste}
                          onClick={() => focusPaste()}
                        >
                          Paste recipe text instead
                        </Button>
                      </div>
                    }
                  >
                    {barcodeError}
                  </Callout>
                )}
                <p className="mt-3 text-[11.5px] leading-relaxed text-subtle">
                  {OFF_ATTRIBUTION}{' '}
                  <a
                    href="https://world.openfoodfacts.org/terms-of-use"
                    target="_blank"
                    rel="noreferrer"
                    className={inlineLinkClass}
                  >
                    Open Food Facts terms of use
                  </a>
                </p>
              </div>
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
                    setDishError(null)
                  }}
                  className={inputClass}
                />
                <Button
                  variant="primary"
                  icon={UtensilsCrossed}
                  onClick={handleFindDish}
                  disabled={busy !== null}
                  className="shrink-0"
                >
                  {busy === 'dish' ? 'Finding…' : 'Find a typical recipe'}
                </Button>
              </div>
              <p id="dish-name-hint" className={cx(helperClass, 'mt-1.5')}>
                Generates a typical recipe with estimated quantities, or matches the 3 demo recipes
                below. Paste text always works.
              </p>
              {busy === 'dish' && (
                <LoadingStages stages={STAGES.dish} activeIndex={stageIndex} />
              )}
              {dishError && (
                <ExtractErrorCard
                  error={dishError}
                  onPasteInstead={() => focusPaste(dishError.partialText)}
                  extra={
                    <Button
                      variant="ghost"
                      icon={Pencil}
                      onClick={() => store.startRecipe(blankRecipe())}
                    >
                      Enter ingredients manually
                    </Button>
                  }
                />
              )}
            </div>
          )}
        </div>
      </Card>

      <section
        ref={pastePanelRef}
        className="card3d mt-6 scroll-mt-24 rounded-card p-5 sm:p-6"
      >
        <div className="flex items-start gap-3">
          <span className="tile3d h-10 w-10 shrink-0 rounded-control" aria-hidden="true">
            <ClipboardPaste className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-ink">Paste recipe text</h2>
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
            ref={pasteRef}
            id="paste-text"
            rows={7}
            value={pasteText}
            placeholder={'2 tbsp butter\n1 cup tomato puree\n1/2 cup heavy cream\n2 cloves garlic\n1 tsp garam masala'}
            aria-describedby={pasteError ? 'paste-text-error' : pasteNotice ? 'paste-text-notice' : undefined}
            onChange={(event) => {
              setPasteText(event.target.value)
              setPasteError(null)
              setPasteNotice(null)
            }}
            className="input3d mt-1.5 w-full rounded-control border border-line-strong px-3.5 py-3 text-sm leading-relaxed text-ink placeholder:text-subtle"
          />
          {pasteError && (
            <p id="paste-text-error" role="alert" className="mt-1.5 text-[12.5px] text-danger">
              {pasteError}
            </p>
          )}
          {!pasteError && pasteNotice && (
            <p id="paste-text-notice" className="mt-1.5 text-[12.5px] font-medium text-accent-dark">
              {pasteNotice}
            </p>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button
            variant="primary"
            icon={ClipboardPaste}
            onClick={handleParsePaste}
            disabled={busy !== null}
          >
            {busy === 'paste' ? 'Parsing…' : 'Parse ingredients'}
          </Button>
          <Button
            variant="ghost"
            icon={Pencil}
            disabled={busy !== null}
            onClick={() => store.startRecipe(blankRecipe())}
          >
            Enter ingredients manually
          </Button>
        </div>
        {busy === 'paste' && (
          <LoadingStages stages={STAGES.paste} activeIndex={stageIndex} />
        )}

        <div className="mt-6 border-t border-line pt-5">
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">Try a demo recipe</h2>
          <p className="mt-1 text-[12.5px] leading-relaxed text-subtle">
            All 3 demo recipes serve 4 and use cached USDA data.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {demos.map((recipe, index) => (
              <button
                key={recipe.dishName}
                type="button"
                data-tour={index === 0 ? 'demo-recipe' : undefined}
                disabled={busy !== null}
                onClick={() => store.startRecipe(recipe)}
                className="demo-chip inline-flex min-h-11 items-center gap-2.5 rounded-control px-4 py-2 text-left disabled:pointer-events-none disabled:opacity-50"
              >
                <span className="text-[13px] font-semibold">{recipe.dishName}</span>
                <span className="demo-chip-sub text-[11.5px]">
                  {recipe.servings} servings
                </span>
                <ArrowUpRight className="demo-chip-arrow h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>

        <p className={cx(helperClass, 'mt-5')}>
          Only the recipe link, text, image, dish name, or barcode is sent to the local server for
          extraction — your household profile stays on this device. Demo recipes, pasted text, and
          manual entry work offline with cached data.
        </p>
      </section>
    </div>
  )
}
