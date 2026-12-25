import { useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import { DANGER, ErrorNote, FIELD, PRIMARY, QUIET, SAVE_ERROR, SECONDARY, Sheet } from '../components/ui'
import { deleteMeal, estimateMeal, preparePhoto, saveMeal } from '../lib/food'
import { formatNumber, parseNumber } from '../lib/numbers'

const toForm = (meal) => ({ name: meal?.name ?? '', kcal: String(meal?.kcal ?? ''), protein: String(meal?.protein_g ?? ''), detail: meal?.detail ?? '', margin: meal?.margin })
const whole = (text, max) => { const n = parseNumber(text); return n !== null && n >= 0 && n <= max ? Math.round(n) : null }

/** Añadir una comida (foto, frase, habitual o a mano) o cambiar una ya apuntada (`meal`). */
export default function MealSheet({ date, meal, usual, onSaved, onDeleted, onClose }) {
  const input = useRef(null)
  const [form, setForm] = useState(meal ? toForm(meal) : null)
  const [image, setImage] = useState(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')

  async function run(label, action, message) {
    setBusy(label)
    setError('')
    try {
      await action()
    } catch (e) {
      console.error('Comida:', e)
      setError(message ?? e.message)
      setBusy(null)
    }
  }

  const calculate = (photo) => run('calc', async () => {
    const previous = form && { name: form.name, kcal: whole(form.kcal, 10000), protein_g: whole(form.protein, 1000), margin: form.margin }
    setForm(toForm(await estimateMeal({ image: photo, text, previous })))
    setText('')
    setBusy(null)
  })
  function handleFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    run('calc', async () => {
      const photo = await preparePhoto(file)
      setImage(photo)
      await calculate(photo)
    }, 'No se ha podido abrir la foto.')
  }
  const save = (values) => run('save', async () => onSaved(await saveMeal({ id: meal?.id, log_date: date, ...values })), SAVE_ERROR)
  const remove = () => run('save', async () => { await deleteMeal(meal.id); onDeleted(meal.id) }, SAVE_ERROR)

  const values = form && { name: form.name.trim(), kcal: whole(form.kcal, 10000), protein_g: form.protein.trim() === '' ? 0 : whole(form.protein, 1000) }
  const valid = values && values.name && values.kcal !== null && values.protein_g !== null
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }), className: `mt-1 ${FIELD}` })
  const describe = (event) => { event.preventDefault(); if (text.trim()) calculate(image) }

  return (
    <Sheet title={meal ? 'Cambiar comida' : 'He comido…'} onClose={onClose}>
      <ErrorNote>{error}</ErrorNote>
      {image && <img src={`data:image/jpeg;base64,${image}`} alt="" className="mb-4 h-40 w-full rounded-lg object-cover" />}

      {busy === 'calc' ? (
        <p role="status" className="py-12 text-center text-muted-foreground">Calculando…</p>
      ) : form ? (
        <>
          <form onSubmit={(e) => { e.preventDefault(); if (valid) save(values) }} className="space-y-3">
            <label className="block text-sm text-muted-foreground">Comida<input maxLength={80} {...field('name')} /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-sm text-muted-foreground">Calorías<input inputMode="numeric" placeholder="kcal" {...field('kcal')} /></label>
              <label className="text-sm text-muted-foreground">Proteína<input inputMode="numeric" placeholder="g" {...field('protein')} /></label>
            </div>
            {form.detail && <p className="text-sm text-muted-foreground">{form.detail}</p>}
            <button type="submit" disabled={!valid || busy} className={`w-full ${PRIMARY}`}>Guardar</button>
          </form>
          {meal
            ? <button type="button" disabled={busy} onClick={remove} className={`mt-2 w-full ${DANGER}`}>Borrar</button>
            : form.detail && (
              <form onSubmit={describe} className="mt-3 flex gap-2">
                <input aria-label="Corregir" placeholder="¿Algo no cuadra? «Era el doble»" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} className={FIELD} />
                {text.trim() && <button type="submit" className={SECONDARY}>Corregir</button>}
              </form>
            )}
        </>
      ) : (
        <>
          <button type="button" disabled={busy} onClick={() => input.current.click()} className={`flex w-full items-center justify-center gap-2 ${PRIMARY}`}>
            <Camera className="h-5 w-5" strokeWidth={1.75} />Foto
          </button>
          <form onSubmit={describe} className="mt-3 flex gap-2">
            <input aria-label="Describir" placeholder="O escríbelo: dos huevos y una tostada" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} className={FIELD} />
            {text.trim() && <button type="submit" disabled={busy} className={SECONDARY}>Calcular</button>}
          </form>
          <ul className="mt-4 divide-y divide-border rounded-lg bg-surface">
            {usual.map(({ name, kcal, protein_g }) => (
              <li key={name}>
                <button type="button" disabled={busy} onClick={() => save({ name, kcal, protein_g })} className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left disabled:opacity-40">
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{formatNumber(kcal, 0)} kcal · {protein_g} g</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy} onClick={() => { setForm(toForm()); setError('') }} className={`mt-2 w-full ${QUIET}`}>Apuntar a mano</button>
        </>
      )}
      {/* Con estos tipos, el iPhone convierte sus fotos HEIC a JPEG. */}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Foto de la comida" onChange={handleFile} className="hidden" />
    </Sheet>
  )
}
