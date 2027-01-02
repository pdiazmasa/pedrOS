/**
 * Trabajos largos de cada proyecto (casar audios, analizar, exportar…). Viven fuera de la pantalla del editor:
 * si se abre otro proyecto siguen, y el resultado espera a que se vuelva.
 * Un trabajo: { id, op, text, progress (0-1 o null), began, shown, done, result, error, chat (lo pidió Pedrito), seen (ya sabe cómo ha acabado) }.
 */
import { useSyncExternalStore } from 'react'
import { disk } from './disk'

const NAMES = {
  sincronizar: 'Casar vídeos y audios', multicamara: 'Poner en hora las cámaras', replicar: 'Replicar el vídeo', tapar: 'Seguir la zona', seguir_mascara: 'Seguir con la máscara', pegar: 'Pegar a lo que se mueve', lupa: 'Poner la lupa', corto: 'Sacar un corto', tapar_palabras: 'Tapar palabras', recortar: 'Recortar', profundidad: 'Dar profundidad', presentar: 'Hacer la pegatina', escuchar: 'Escuchar la mezcla', mezclar: 'Equilibrar los efectos', collage: 'Montar el collage', stock: 'Buscar en el banco de vídeos', traer_stock: 'Bajar del banco de vídeos', leer_en_voz_alta: 'Leer en voz alta', animacion: 'Dibujar la animación',
  exportar: 'Exportar', analizar: 'Mirar los vídeos', transcribir: 'Escuchar lo que se dice', subtitulos: 'Crear subtítulos',
}
export const nameOf = (op) => NAMES[op] ?? op

const all = new Map() // proyecto → [trabajo, …]
const controls = new Map() // trabajo → AbortController
const none = []
const listeners = new Set()
let count = 0
let awake = false
function put(project, change) {
  all.set(project, change(all.get(project) ?? none))
  for (const l of listeners) l()
  const working = [...all.values()].some((list) => list.some((j) => !j.done))
  if (working !== awake) { awake = working; disk?.awake?.(working)?.catch(() => {}) }
}
const change = (project, id, values) => { if (jobsOf(project).some((j) => j.id === id)) put(project, (list) => list.map((j) => (j.id === id ? { ...j, ...values } : j))) }

export const jobsOf = (project) => all.get(project) ?? none
export const useJobs = (project) => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => jobsOf(project))
/** Pedrito ya sabe cómo han acabado. */
export const markSeen = (project) => { if (jobsOf(project).some((j) => j.done && !j.seen)) put(project, (list) => list.map((j) => (j.done ? { ...j, seen: true } : j))) }
/** Pedrito ya no espera a los que siguen: se acaban, pero no continúa con ellos. */
export const letGo = (project) => { if (jobsOf(project).some((j) => j.chat && !j.seen)) put(project, (list) => list.map((j) => ({ ...j, chat: false }))) }
export const cancelJob = (id) => controls.get(id)?.abort()

/** Empieza un trabajo. `work(say, signal)` devuelve el resultado. `say(texto)` cuenta por dónde va («Leyendo · 40 %») y falla si se ha cancelado. */
export function startJob(project, { op, chat = false }, work) {
  const id = ++count
  const control = new AbortController()
  const { signal } = control
  controls.set(id, control)
  put(project, (list) => [...list.filter((j) => !j.done || !j.seen).slice(-8), { id, op, text: '', progress: null, began: Date.now(), shown: false, chat, done: false, seen: false }])
  const timer = setTimeout(() => change(project, id, { shown: true }), 1500)
  const say = (text) => {
    signal.throwIfAborted()
    const [, words, percent] = /^(.*?)(?: · (\d+) %)?$/s.exec(String(text))
    change(project, id, { text: words, progress: percent === undefined ? null : Number(percent) / 100 })
  }
  const run = Promise.race([(async () => work(say, signal))(), new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('El usuario lo ha cancelado.'))))])
  const end = (values) => { clearTimeout(timer); controls.delete(id); change(project, id, { done: true, ...values }) }
  run.then((result) => end({ progress: 1, result }), (e) => { if (!signal.aborted) console.warn('Trabajo:', op, e); end({ error: e.message, cancelled: signal.aborted }) })
  return { id, run, seen: () => change(project, id, { seen: true }) }
}

/** Cuánto falta, en palabras, o '' si aún no se puede saber. */
export function remaining({ began, progress }, now = Date.now()) {
  const spent = (now - began) / 1000
  if (!progress || progress < 0.03 || spent < 5) return ''
  const left = (spent * (1 - progress)) / progress
  return left < 50 ? 'menos de 1 min' : left < 5400 ? `unos ${Math.round(left / 60)} min` : `unas ${Math.round(left / 3600)} h`
}
/** Para Pedrito: lo que está en marcha y lo que ha acabado. */
export const jobsFor = (project) => jobsOf(project).map((j) => ({ op: j.op, ...(!j.done ? { en_marcha: true, va_por: `${j.text}${j.progress === null ? '' : ` · ${Math.round(j.progress * 100)} %`}`, falta: remaining(j) || undefined } : j.error ? { error: j.error } : { resultado: j.result }) }))
