import { keyTime, valueAt } from './keys'
import { placeOf, setAt } from './model'
import { useTime } from './useTime'

/** Valor de un ajuste en el cabezal y cómo cambiarlo: [valor, cambiar]. */
export function useProp({ project, id, clock, edit }, prop) {
  const place = placeOf(project, id)
  const value = useTime(clock, (time) => valueAt(place.clip, prop, keyTime(place, time)))
  return [value, (v) => edit((p) => setAt(p, id, { [prop]: v }, clock.get()), `${prop}-${id}`)]
}
