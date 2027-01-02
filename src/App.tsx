import { useEffect } from 'react'
import { X } from 'lucide-react'
import { AppShell } from './components/Layout'
import { TutorialProvider } from './components/Tutorial'
import { Callout } from './components/ui'
import { useAppStore } from './lib/store'
import { HouseholdScreen } from './screens/HouseholdScreen'
import { InputScreen } from './screens/InputScreen'
import { ReviewScreen } from './screens/ReviewScreen'
import { SwapsScreen } from './screens/SwapsScreen'
import { VerdictScreen } from './screens/VerdictScreen'

export default function App() {
  const store = useAppStore()

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [store.step])

  return (
    <TutorialProvider store={store}>
      <AppShell step={store.step} canNavigate={store.canNavigate} onNavigate={store.goTo}>
        {store.storageNotice && (
          <Callout
            tone="warn"
            className="mb-6"
            action={
              <button
                type="button"
                onClick={store.dismissNotice}
                className="inline-flex h-9 items-center gap-1.5 rounded-control px-2 text-[12.5px] font-semibold text-warn underline underline-offset-4 transition-colors hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Dismiss
              </button>
            }
          >
            {store.storageNotice}
          </Callout>
        )}

        <div key={store.step} className="step-enter">
          {store.step === 'household' && <HouseholdScreen store={store} />}
          {store.step === 'input' && <InputScreen store={store} />}
          {store.step === 'review' && <ReviewScreen store={store} />}
          {store.step === 'verdict' && <VerdictScreen store={store} />}
          {store.step === 'swaps' && <SwapsScreen store={store} />}
        </div>
      </AppShell>
    </TutorialProvider>
  )
}
