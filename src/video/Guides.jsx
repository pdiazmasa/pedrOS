/** Lo que tapa cada red en un vídeo vertical, aproximado (cambia algo según el móvil): [arriba, derecha, abajo, izquierda], en partes del fotograma. */
const APPS = { tiktok: [0.07, 0.13, 0.2, 0.05], reels: [0.12, 0.12, 0.21, 0.05], shorts: [0.08, 0.14, 0.2, 0.05] }

/** Guías sobre el visor. No salen en el vídeo. */
export default function Guides({ kind }) {
  if (!kind) return null
  if (kind === 'thirds') return <svg aria-hidden="true" viewBox="0 0 3 3" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full"><path d="M1 0V3M2 0V3M0 1H3M0 2H3" stroke="#fff" strokeOpacity=".5" strokeWidth="1" vectorEffect="non-scaling-stroke" /></svg>
  const [t, r, b, l] = APPS[kind] ?? [0.1, 0.1, 0.1, 0.1]
  const inset = { top: `${t * 100}%`, right: `${r * 100}%`, bottom: `${b * 100}%`, left: `${l * 100}%` }
  return <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden"><span className={`absolute border border-dashed border-[#fff]/70 ${APPS[kind] ? 'shadow-[0_0_0_9999px_rgba(255,69,58,.18)]' : ''}`} style={inset} /></span>
}
