import { useCallback, useEffect, useRef, useState } from 'react'

const cache = new Map()
export const clearData = () => cache.clear()

/**
 * Datos de una pantalla: enseña al momento lo último visto y lo actualiza por detrás.
 * `load` debe ser estable (definida fuera del componente o con useCallback).
 */
export function useData(key, load) {
  const [state, setState] = useState({ key: null, data: null, failed: false })
  const version = useRef(0)

  const reload = useCallback(async () => {
    const mine = ++version.current
    try {
      const data = await load()
      if (mine !== version.current) return // ha cambiado algo mientras cargaba
      cache.set(key, data)
      setState({ key, data, failed: false })
    } catch (error) {
      console.error(`${key}:`, error)
      if (mine === version.current) setState({ key, data: cache.get(key) ?? null, failed: true })
    }
  }, [key, load])

  useEffect(() => {
    const counter = version
    queueMicrotask(reload)
    window.addEventListener('pedrito:refresh', reload)
    return () => { counter.current++; window.removeEventListener('pedrito:refresh', reload) }
  }, [reload])

  const setData = useCallback((change) => {
    version.current++
    const data = change(cache.get(key))
    cache.set(key, data)
    setState({ key, data, failed: false })
  }, [key])

  const data = (state.key === key ? state.data : null) ?? cache.get(key) ?? null
  return { data, setData, reload, failed: state.key === key && state.failed }
}
