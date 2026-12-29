/** Aspectos y textos guardados para usarlos en cualquier vídeo. Se quedan en este ordenador. */
import { useSyncExternalStore } from 'react'
import { lookOfItem } from './model'

const KEY = 'editator-preajustes'
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? [] } catch { return [] } }
let list = load()
const listeners = new Set()
const put = (next) => { localStorage.setItem(KEY, JSON.stringify(next)); list = next; for (const l of listeners) l() }
/** [{ id, name, list ('clips', 'texts', 'audio' o 'effects'), item }] */
export const usePresets = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => list)
export const presetsNow = () => list
export function savePreset(name, found) {
  const preset = { id: crypto.randomUUID().slice(0, 8), name: name.trim().slice(0, 40) || 'Preajuste', list: found.list === 'overlays' ? 'clips' : found.list, item: lookOfItem(found) }
  put([preset, ...list.filter((p) => p.name !== preset.name || p.list !== preset.list)].slice(0, 200))
}
export const dropPreset = (id) => put(list.filter((p) => p.id !== id))
