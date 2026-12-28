import { useCallback, useRef, useState } from 'react'
import { buildCaptions } from './model'
import { transcribe } from './speech'

/** Crear subtítulos: `job` es { stage, progress } mientras trabaja. */
export function useCaptions(edit) {
  const [job, setJob] = useState(null)
  const [error, setError] = useState('')
  const running = useRef(null)

  /** Devuelve una promesa que falla si no se han podido crear. */
  const start = useCallback((project, language) => {
    running.current ??= (async () => {
      setError('')
      setJob({ stage: 'sound', progress: 0 })
      try {
        const words = await transcribe(project, language, setJob)
        if (!words.length) throw new Error('No se ha oído ninguna voz.')
        edit((p) => buildCaptions(p, words))
      } catch (e) {
        if (e.name !== 'AbortError') {
          console.error('Subtítulos:', e)
          setError(e.message || 'No se han podido crear.')
        }
        throw e
      } finally {
        running.current = null
        setJob(null)
      }
    })()
    return running.current
  }, [edit])
  return { job, error, start }
}
