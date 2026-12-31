/**
 * Fotogramas clave: `item.keys` = { [ajuste]: [[t, valor], …] }, ordenados. Entre dos, el valor va del uno al otro.
 * `t` son segundos del original si el elemento es un vídeo o un audio (así siguen en su sitio al recortar o cambiar
 * la velocidad); en textos, fotos y congelados, segundos desde que empieza.
 */
import { sourceFrom } from './speed'

const DEFAULTS = { zoom: 1, x: 0, y: 0, angle: 0, opacity: 1, volume: 1, maskX: 0.5, maskY: 0.5, maskSize: 0.6, maskTall: 1, maskAngle: 0, maskSoft: 0 }
const NEAR = 0.02
const moves = (item) => item.in !== undefined && !item.hold && item.duration === undefined
export const keyTime = ({ clip, start }, time) => (moves(clip) ? sourceFrom(clip, time - start) : time - start)
const hasKeys = (item, prop) => Boolean(item.keys?.[prop]?.length)
export const keyAt = (item, prop, t) => item.keys?.[prop]?.find(([k]) => Math.abs(k - t) < NEAR)

export function valueAt(item, prop, t) {
  const list = item.keys?.[prop]
  if (!list?.length) return item[prop] ?? DEFAULTS[prop]
  if (t <= list[0][0]) return list[0][1]
  for (let i = 1; i < list.length; i++) {
    const [[t0, a], [t1, b]] = [list[i - 1], list[i]]
    if (t > t1) continue
    const f = (t - t0) / (t1 - t0)
    return a + (b - a) * (item.ease ? f * f * (3 - 2 * f) : f)
  }
  return list.at(-1)[1]
}

/** El elemento con los valores que tiene en `t`. */
export function resolve(item, t) {
  if (!item.keys) return item
  const now = { ...item }
  for (const prop of Object.keys(item.keys)) now[prop] = valueAt(item, prop, t)
  return now
}

const tidyKeys = (keys) => { const left = Object.fromEntries(Object.entries(keys).filter(([, list]) => list?.length)); return Object.keys(left).length ? left : undefined }
const put = (list, t, value) => [...list.filter(([k]) => Math.abs(k - t) >= NEAR), [Math.round(t * 1000) / 1000, value]].sort((a, b) => a[0] - b[0])

/** Cambia valores en `t`: los que tienen claves guardan ahí una; los demás cambian para todo el elemento. */
export function setValues(item, values, t) {
  const next = { ...item }
  for (const [prop, value] of Object.entries(values)) {
    if (hasKeys(item, prop)) next.keys = { ...next.keys, [prop]: put(next.keys[prop], t, value) }
    else next[prop] = value
  }
  return next
}

/** Pone una clave en `t` para esos ajustes, o la quita si ya la había. */
export function toggleKeys(item, props, t) {
  const on = props.every((prop) => keyAt(item, prop, t))
  const keys = { ...item.keys }
  const next = { ...item }
  for (const prop of props) {
    const value = valueAt(item, prop, t)
    if (on) { keys[prop] = keys[prop].filter(([k]) => Math.abs(k - t) >= NEAR); next[prop] = value } else keys[prop] = put(keys[prop] ?? [], t, value)
  }
  next.keys = tidyKeys(keys)
  return next
}

/** Lleva claves de un instante a otro: `pairs` = [[antes, después], …]. Si ya hay una en el sitio nuevo, la que llega la sustituye. */
export function moveKeys(item, pairs) {
  const to = new Map(pairs)
  const keys = Object.fromEntries(Object.entries(item.keys ?? {}).map(([prop, list]) => {
    const moved = list.filter(([t]) => to.has(t)).map(([t, v]) => [to.get(t), v])
    return [prop, moved.reduce((rest, [t, v]) => put(rest, t, v), list.filter(([t]) => !to.has(t)))]
  }))
  return { ...item, keys: tidyKeys(keys) }
}
/** Quita las claves de esos instantes. El ajuste que se queda sin ninguna conserva su último valor. */
export function removeKeys(item, times) {
  const next = { ...item, keys: { ...item.keys } }
  for (const [prop, list] of Object.entries(item.keys ?? {})) {
    next.keys[prop] = list.filter(([t]) => !times.includes(t))
    if (!next.keys[prop].length) next[prop] = list.find(([t]) => times.includes(t))[1]
  }
  next.keys = tidyKeys(next.keys)
  return next
}

const map = (item, change) => (item.keys ? { ...item, keys: Object.fromEntries(Object.entries(item.keys).map(([prop, list]) => change(prop, list))) } : item)
/** Corre las claves, para los elementos que las cuentan desde su inicio. */
export const shiftKeys = (item, by) => (moves(item) ? item : map(item, (prop, list) => [prop, list.map(([t, v]) => [t + by, v])]))
/** Pasa claves a otro ajuste u otra escala: `rules` = { zoom: ['size', (v) => …] }. */
export const convertKeys = (item, rules) => map(item, (prop, list) => (rules[prop] ? [rules[prop][0], list.map(([t, v]) => [t, rules[prop][1](v)])] : [prop, list]))
/** Todos los instantes con clave, sin repetir. */
export const keyTimes = (item) => [...new Set(Object.values(item.keys ?? {}).flatMap((list) => list.map(([t]) => t)))].sort((a, b) => a - b)
