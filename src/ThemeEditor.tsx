import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { Check, ChevronDown, Palette, RotateCcw, Sparkles, Zap } from 'lucide-react'

// ── Types & constants ───────────────────────────────────────────

export interface Theme {
  background: string
  text: string
  font: string
  size: number
  padding: number
  margin: number
}

interface ThemeEditorProps {
  /** Theme shown when the editor opens. */
  initialTheme?: Theme
  /** Called on every change, for real-time updates outside the preview. */
  onChange?: (theme: Theme) => void
  /** Shows the "Apply theme" button and receives the theme when pressed. */
  onApply?: (theme: Theme) => void
}

const DEFAULT_THEME: Theme = {
  background: '#ffffff',
  text: '#1d1d1f',
  font: 'apple',
  size: 16,
  padding: 24,
  margin: 12,
}

const FONTS = [
  { id: 'apple', label: 'SF Pro', stack: '"SF Pro Text", -apple-system, BlinkMacSystemFont, "Geist Variable", sans-serif' },
  { id: 'geist', label: 'Geist', stack: '"Geist Variable", Geist, sans-serif' },
  { id: 'system', label: 'System', stack: 'system-ui, sans-serif' },
  { id: 'serif', label: 'Serif', stack: 'Georgia, "Times New Roman", serif' },
  { id: 'mono', label: 'Mono', stack: 'ui-monospace, Consolas, monospace' },
]

const SIZES = [14, 16, 18, 20]
const MAX_SPACING = 48

const BACKGROUND_SWATCHES = ['#ffffff', '#f5f5f7', '#f4f8fb', '#1d1d1f', '#000000']
const TEXT_SWATCHES = ['#1d1d1f', '#333333', '#000000', '#f5f5f7', '#ffffff']

const FOCUS =
  'outline-none hover:border-[hsl(var(--muted-foreground))] focus-visible:border-[hsl(var(--link))] focus-visible:ring-1 focus-visible:ring-[hsl(var(--link))]'
const FIELD = `rounded-[var(--radius)] border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] transition-colors duration-250 ${FOCUS}`
const LABEL = 'text-sm font-medium text-[hsl(var(--foreground))]'

// ── Colour helpers ──────────────────────────────────────────────

const isHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value)

const toRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

function luminance(hex: string) {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastRatio(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// ── Building blocks ─────────────────────────────────────────────

function IconBox({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--surface-elevated))] text-[hsl(var(--link))]">
      {children}
    </span>
  )
}

function Section({ children }: { children: ReactNode }) {
  return <section className="border-b border-[hsl(var(--border))] p-4 last:border-b-0">{children}</section>
}

interface ColorPickerProps {
  label: string
  color: string
  swatches: string[]
  onChange: (color: string) => void
}

function ColorPicker({ label, color, swatches, onChange }: ColorPickerProps) {
  const id = useId()
  // Holds an unfinished hex value while typing; null means "show the real colour".
  const [draft, setDraft] = useState<string | null>(null)

  function handleText(value: string) {
    const hex = value.startsWith('#') ? value : `#${value}`
    if (isHex(hex)) {
      setDraft(null)
      onChange(hex.toLowerCase())
    } else {
      setDraft(value)
    }
  }

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <IconBox><Palette className="h-4 w-4" aria-hidden="true" /></IconBox>
        <label htmlFor={id} className={LABEL}>{label}</label>
      </div>

      <div className="flex gap-2">
        <input
          type="color"
          value={color}
          aria-label={`${label}: colour wheel`}
          onChange={(e) => { setDraft(null); onChange(e.target.value) }}
          className={`h-10 w-12 shrink-0 cursor-pointer p-1 ${FIELD}`}
        />
        <input
          id={id}
          type="text"
          value={draft ?? color}
          maxLength={7}
          spellCheck={false}
          aria-invalid={draft !== null}
          onChange={(e) => handleText(e.target.value)}
          onBlur={() => setDraft(null)}
          className={`h-10 w-full min-w-0 px-3 font-mono ${FIELD}`}
        />
      </div>

      <div className="mt-3 flex gap-2">
        {swatches.map((swatch) => (
          <button
            key={swatch}
            type="button"
            aria-label={`Use ${swatch}`}
            aria-pressed={swatch === color}
            onClick={() => { setDraft(null); onChange(swatch) }}
            style={{ backgroundColor: swatch }}
            className={`h-8 w-8 cursor-pointer rounded-[var(--radius)] border transition-colors duration-250 ${FOCUS} ${
              swatch === color ? 'border-[hsl(var(--link))] ring-1 ring-[hsl(var(--link))]' : 'border-[hsl(var(--border))]'
            }`}
          />
        ))}
      </div>
    </div>
  )
}

interface TypographySelectorProps {
  font: string
  size: number
  onChange: (value: { font: string; size: number }) => void
}

function TypographySelector({ font, size, onChange }: TypographySelectorProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const selected = FONTS.find((f) => f.id === font) ?? FONTS[0]

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  function toggle() {
    setActive(FONTS.indexOf(selected))
    setOpen((value) => !value)
  }

  function choose(index: number) {
    onChange({ font: FONTS[index].id, size })
    setOpen(false)
  }

  function handleKey(e: KeyboardEvent) {
    if (e.key === 'Escape' || e.key === 'Tab') return setOpen(false)
    if (!['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) return
    e.preventDefault()
    if (!open) return toggle()
    if (e.key === 'ArrowDown') setActive((i) => (i + 1) % FONTS.length)
    else if (e.key === 'ArrowUp') setActive((i) => (i - 1 + FONTS.length) % FONTS.length)
    else choose(active)
  }

  return (
    <div>
      <p id={`${id}-label`} className={`mb-3 ${LABEL}`}>Choose Font Style</p>

      <div ref={rootRef}>
        <button
          type="button"
          role="combobox"
          aria-labelledby={`${id}-label ${id}-value`}
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={open ? `${id}-${active}` : undefined}
          onClick={toggle}
          onKeyDown={handleKey}
          className={`flex h-10 w-full cursor-pointer items-center justify-between px-3 ${FIELD}`}
        >
          <span id={`${id}-value`} style={{ fontFamily: selected.stack }}>{selected.label}</span>
          <ChevronDown
            aria-hidden="true"
            className={`h-4 w-4 text-[hsl(var(--muted-foreground))] transition-transform duration-250 ${open ? 'rotate-180' : ''}`}
          />
        </button>

        {/* The grid row animates 0fr → 1fr, which slides the list open. */}
        <div
          inert={!open}
          className={`grid transition-[grid-template-rows,opacity] duration-250 ease-out ${
            open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
        >
          <div className="overflow-hidden">
            <ul
              id={`${id}-list`}
              role="listbox"
              aria-labelledby={`${id}-label`}
              className="mt-2 rounded-[var(--radius)] border border-[hsl(var(--border))] bg-[hsl(var(--surface-elevated))] p-1"
            >
              {FONTS.map((option, index) => (
                <li
                  key={option.id}
                  id={`${id}-${index}`}
                  role="option"
                  aria-selected={option.id === selected.id}
                  onPointerEnter={() => setActive(index)}
                  onClick={() => choose(index)}
                  style={{ fontFamily: option.stack }}
                  className={`flex cursor-pointer items-center justify-between rounded-md px-3 py-2 text-sm transition-colors duration-250 ${
                    index === active
                      ? 'bg-[hsl(var(--border))] text-[hsl(var(--foreground))]'
                      : 'text-[hsl(var(--foreground-secondary))]'
                  }`}
                >
                  {option.label}
                  {option.id === selected.id && <Check className="h-4 w-4 text-[hsl(var(--link))]" aria-hidden="true" />}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div role="group" aria-label="Font size" className="mt-3 grid grid-cols-4 gap-2">
        {SIZES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === size}
            onClick={() => onChange({ font, size: option })}
            className={`h-9 cursor-pointer rounded-full border text-sm transition-colors duration-250 ${FOCUS} ${
              option === size
                ? 'border-[hsl(var(--link))] text-[hsl(var(--link))]'
                : 'border-[hsl(var(--border))] text-[hsl(var(--foreground-secondary))]'
            }`}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  )
}

interface SpacingControllerProps {
  padding: number
  margin: number
  onChange: (value: { padding: number; margin: number }) => void
}

function SpacingController({ padding, margin, onChange }: SpacingControllerProps) {
  const id = useId()
  const clamp = (value: string) => Math.min(MAX_SPACING, Math.max(0, Math.round(Number(value) || 0)))

  const fields = [
    { key: 'padding', label: 'Padding', value: padding, set: (v: number) => onChange({ padding: v, margin }) },
    { key: 'margin', label: 'Margin', value: margin, set: (v: number) => onChange({ padding, margin: v }) },
  ]

  return (
    <div className="space-y-4">
      {fields.map(({ key, label, value, set }) => (
        <div key={key}>
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor={`${id}-${key}`} className={LABEL}>{label}</label>
            <span className="flex items-center gap-2 text-xs text-[hsl(var(--muted-foreground))]">
              <input
                id={`${id}-${key}`}
                type="number"
                min={0}
                max={MAX_SPACING}
                value={String(value)}
                onChange={(e) => set(clamp(e.target.value))}
                className={`h-9 w-16 px-2 text-right tabular-nums ${FIELD}`}
              />
              px
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={MAX_SPACING}
            value={value}
            aria-label={`${label} slider`}
            onChange={(e) => set(clamp(e.target.value))}
            className="w-full cursor-pointer accent-[hsl(var(--link))]"
          />
        </div>
      ))}
    </div>
  )
}

function LivePreview({ theme }: { theme: Theme }) {
  const ratio = contrastRatio(theme.background, theme.text)
  const readable = ratio >= 4.5
  const stack = (FONTS.find((f) => f.id === theme.font) ?? FONTS[0]).stack

  const mix = (amount: number) => `color-mix(in srgb, ${theme.text} ${amount}%, ${theme.background})`
  const card: CSSProperties = {
    backgroundColor: mix(7),
    border: `1px solid ${mix(17)}`,
    borderRadius: 'var(--radius)',
    padding: theme.padding,
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col rounded-[var(--radius)] border border-[hsl(var(--border))] bg-[hsl(var(--surface))]">
      <header className="flex flex-wrap items-center gap-3 border-b border-[hsl(var(--border))] p-4">
        <IconBox><Zap className="h-4 w-4" aria-hidden="true" /></IconBox>
        <h2 className="text-base font-semibold text-[hsl(var(--foreground))]">Live Theme Preview</h2>
        <p
          role="status"
          className={`ml-auto text-xs ${readable ? 'text-[hsl(var(--muted-foreground))]' : 'text-[hsl(var(--link))]'}`}
        >
          Contrast {ratio.toFixed(1)}:1{readable ? '' : ' (hard to read)'}
        </p>
      </header>

      <div
        className="flex-1 rounded-b-[var(--radius)] transition-colors duration-250"
        style={{
          backgroundColor: theme.background,
          color: theme.text,
          fontFamily: stack,
          fontSize: theme.size,
          padding: theme.padding,
        }}
      >
        <div className="grid sm:grid-cols-2" style={{ gap: theme.margin }}>
          <div className="transition-colors duration-250" style={card}>
            <p style={{ color: mix(65), fontSize: '0.875em' }}>This month</p>
            <p className="font-semibold tabular-nums" style={{ fontSize: '2em', lineHeight: 1.3 }}>1.284 €</p>
            <div className="mt-3 h-2 overflow-hidden rounded-full" style={{ backgroundColor: mix(17) }}>
              <div className="h-full w-3/5 bg-[hsl(var(--link))]" />
            </div>
          </div>

          <div className="transition-colors duration-250" style={card}>
            <Sparkles className="mb-2 h-5 w-5 text-[hsl(var(--link))]" aria-hidden="true" />
            <p className="font-semibold">Card title</p>
            <p style={{ color: mix(65), fontSize: '0.875em' }}>Secondary text follows the colours you choose.</p>
          </div>

          <div className="transition-colors duration-250 sm:col-span-2" style={card}>
            <p className="font-semibold">Form</p>
            <div
              className="mt-3 rounded-[var(--radius)] px-3 py-2"
              style={{ backgroundColor: theme.background, border: `1px solid ${mix(17)}`, color: mix(65), fontSize: '0.875em' }}
            >
              Text field
            </div>
            <div className="mt-3 flex flex-wrap gap-2 font-medium" style={{ fontSize: '0.875em' }}>
              <span className="rounded-[var(--radius)] bg-[hsl(var(--link))] px-4 py-2 text-white">Primary</span>
              <span className="rounded-[var(--radius)] px-4 py-2" style={{ border: `1px solid ${mix(30)}` }}>Secondary</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Editor ──────────────────────────────────────────────────────

export default function ThemeEditor({ initialTheme = DEFAULT_THEME, onChange, onApply }: ThemeEditorProps) {
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const [applied, setApplied] = useState<Theme>(initialTheme)
  const pending = useMemo(() => JSON.stringify(theme) !== JSON.stringify(applied), [theme, applied])

  function update(patch: Partial<Theme>) {
    const next = { ...theme, ...patch }
    setTheme(next)
    onChange?.(next)
  }

  function apply() {
    setApplied(theme)
    onApply?.(theme)
  }

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 text-[hsl(var(--foreground))] md:flex-row md:items-start">
      <aside
        aria-label="Theme settings"
        className="w-full shrink-0 rounded-[var(--radius)] border border-[hsl(var(--border))] bg-[hsl(var(--surface))] md:max-h-[90vh] md:w-[220px] md:overflow-y-auto lg:w-[250px]"
      >
        <Section>
          <ColorPicker
            label="Select Background Color"
            color={theme.background}
            swatches={BACKGROUND_SWATCHES}
            onChange={(background) => update({ background })}
          />
        </Section>
        <Section>
          <ColorPicker
            label="Select Text Color"
            color={theme.text}
            swatches={TEXT_SWATCHES}
            onChange={(text) => update({ text })}
          />
        </Section>
        <Section>
          <TypographySelector font={theme.font} size={theme.size} onChange={update} />
        </Section>
        <Section>
          <SpacingController padding={theme.padding} margin={theme.margin} onChange={update} />
        </Section>
        <Section>
          <div className="flex flex-col gap-2">
            {onApply && (
              <button
                type="button"
                disabled={!pending}
                onClick={apply}
                className="h-10 cursor-pointer rounded-full border border-transparent bg-[hsl(var(--primary))] text-sm font-semibold text-white outline-none transition-opacity duration-250 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[hsl(var(--foreground))] disabled:cursor-default disabled:opacity-40"
              >
                {pending ? 'Apply theme' : 'Theme applied'}
              </button>
            )}
            <button
              type="button"
              onClick={() => update(DEFAULT_THEME)}
              className={`flex h-10 cursor-pointer items-center justify-center gap-2 ${FIELD} !rounded-full`}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reset
            </button>
          </div>
        </Section>
      </aside>

      <LivePreview theme={theme} />
    </div>
  )
}
