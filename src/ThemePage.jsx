import PageHeader from './components/PageHeader'
import ThemeEditor from './ThemeEditor'
import { loadTheme, saveTheme } from './theme'

export default function ThemePage() {
  return (
    <main className="min-h-screen bg-background px-4 pb-28 font-sans text-foreground sm:px-6">
      <div className="mx-auto max-w-[1200px]">
        <PageHeader title="Tema" back="/mas" />
        <ThemeEditor initialTheme={loadTheme()} onApply={saveTheme} />
      </div>
    </main>
  )
}
