/** Silueta con el músculo principal en color y los secundarios atenuados. */

const ARM = 'M10.6 33 Q8.4 40 9.4 45.4 L13.4 45.4 Q15.4 38.5 15 31.5 Q13 32.8 10.6 33 Z'
const FOREARM = 'M9.2 46.8 Q6.2 54 6.6 62.5 L9.6 62.5 Q13.2 54.5 13.4 46.8 Z'
const SHOULDER = 'M19.4 22.8 Q11 22.6 10.4 32 Q13.2 31.8 15 30 Q16.2 25.8 19.4 22.8 Z'

// Solo la mitad izquierda; la derecha es su reflejo.
const FRONT = [
  ['hombro', SHOULDER],
  ['pecho', 'M29.4 24 L21 23.4 Q16.4 26.6 16.2 32.4 Q22 38 29.4 35.4 Z'],
  ['biceps', ARM],
  ['antebrazo', FOREARM],
  ['abdomen', 'M29.4 37 Q23 39.4 17.6 35.4 L19.8 56 Q25 61.4 29.4 63 Z'],
  ['cuadriceps', 'M19.4 58 Q16.6 72 19.8 88.6 L25.4 88.6 Q27 77 25.4 66 Q22.4 61.6 19.4 58 Z'],
  ['aductor', 'M23 61.4 Q26 64 29 65 Q29.2 76 26.8 84 Q28 73 23 61.4 Z'],
  ['espinilla', 'M20 91 Q18 100 21.4 113.6 L25 113.6 Q27 101 25.8 91 Z'],
]
const BACK = [
  ['hombro', SHOULDER],
  ['trapecio', 'M29.6 17 L26.4 20.8 L20.8 22.8 L29.6 40 Z'],
  ['espalda', 'M19.6 24.6 L29.4 43 L29.4 51.6 L20.4 49.8 Q15.8 40 16.4 30.4 Z'],
  ['triceps', ARM],
  ['antebrazo', FOREARM],
  ['lumbar', 'M20.4 51.2 L29.4 53 L29.4 60 L19.6 57.6 Z'],
  ['gluteo', 'M19.4 59 L29.4 61.4 L29.4 72 Q23 75.4 18 71.6 Q17.6 65 19.4 59 Z'],
  ['femoral', 'M18.2 73.4 Q23.4 76.6 28.8 74.4 Q28.6 83 26.2 89.6 L20 89.6 Q17.6 82 18.2 73.4 Z'],
  ['gemelo', 'M19.8 91.4 Q17 99 20.8 107 L21.8 114 L25 114 L26 107 Q28.4 98.6 26 91.4 Z'],
]
const FRONT_MUSCLES = new Set(['hombro', 'pecho', 'biceps', 'antebrazo', 'abdomen', 'cuadriceps', 'aductor'])

export default function MuscleMap({ main, also = [], className = 'h-16 w-8' }) {
  const shapes = FRONT_MUSCLES.has(main) ? FRONT : BACK

  const half = shapes.map(([muscle, d]) => (
    <path
      key={muscle}
      d={d}
      fill={muscle === main || also.includes(muscle) ? 'hsl(var(--link))' : 'hsl(var(--foreground))'}
      opacity={muscle === main ? 1 : also.includes(muscle) ? 0.4 : 0.16}
    />
  ))

  return (
    <svg viewBox="4 2 52 114" className={`shrink-0 ${className}`} aria-hidden="true">
      <ellipse cx="30" cy="9.4" rx="5.2" ry="6.4" fill="hsl(var(--foreground))" opacity="0.16" />
      <g>{half}</g>
      <g transform="translate(60 0) scale(-1 1)">{half}</g>
    </svg>
  )
}
