/** Cómo se ve el montaje mientras se edita. Solo afecta a este ordenador: al exportar siempre se usan los originales. */
import { useSyncExternalStore } from 'react'

const KEY = 'editator-vista'
export const QUALITIES = [['auto', 'Automática'], ['1080', 'Máxima'], ['720', 'Buena'], ['540', 'Media'], ['360', 'Rápida']]
const START = { proxy: true, quality: 'auto' }
const load = () => { try { return { ...START, ...JSON.parse(localStorage.getItem(KEY)) } } catch { return START } }

let view = load()
const listeners = new Set()
export const viewNow = () => view
export const onView = (listener) => { listeners.add(listener); return () => listeners.delete(listener) }
export function setView(values) {
  view = { ...view, ...values }
  try { localStorage.setItem(KEY, JSON.stringify(view)) } catch { /* sin espacio */ }
  for (const listener of listeners) listener(view)
}
export const useView = () => useSyncExternalStore(onView, viewNow)
/** Lado corto de la vista previa. */
export const viewSize = () => (view.quality === 'auto' ? 720 : Number(view.quality))
