/** Catálogo de ejercicios. `old` son los nombres del módulo anterior, para migrar el historial. */

export const ROUTINES = [
  { id: 'push', label: 'Pecho y tríceps' },
  { id: 'pull', label: 'Espalda y bíceps' },
  { id: 'legs', label: 'Pierna' },
]

export const EXERCISES = [
  // Pecho, hombro y tríceps
  { id: 'press-banca', name: 'Press banca', day: 'push', main: 'pecho', also: ['triceps', 'hombro'], old: ['Press banca (barra)'] },
  { id: 'press-banca-mancuernas', name: 'Press banca con mancuernas', day: 'push', main: 'pecho', also: ['triceps', 'hombro'], old: ['Press banca (mancuerna)'] },
  { id: 'press-inclinado', name: 'Press inclinado', day: 'push', main: 'pecho', also: ['hombro', 'triceps'], old: ['Press inclinado (barra)'] },
  { id: 'press-inclinado-mancuernas', name: 'Press inclinado con mancuernas', day: 'push', main: 'pecho', also: ['hombro', 'triceps'], old: ['Press inclinado (mancuerna)'] },
  { id: 'press-declinado', name: 'Press declinado', day: 'push', main: 'pecho', also: ['triceps'], old: ['Press declinado (barra)', 'Press declinado (mancuerna)'] },
  { id: 'press-maquina', name: 'Press en máquina', day: 'push', main: 'pecho', also: ['triceps'], old: ['Press convergente (máquina)', 'Press horizontal (máquina)', 'Press inclinado (máquina)'] },
  { id: 'contractora', name: 'Contractora', day: 'push', main: 'pecho', also: [], old: ['Contractora / Mariposa (máquina)', 'Contractora de pecho (máquina)'] },
  { id: 'aperturas', name: 'Aperturas con mancuernas', day: 'push', main: 'pecho', also: [], old: ['Aperturas planas (mancuerna)', 'Aperturas inclinadas (mancuerna)', 'Aperturas declinadas (mancuerna)'] },
  { id: 'cruce-poleas', name: 'Cruce de poleas', day: 'push', main: 'pecho', also: ['hombro'], old: ['Cruce de poleas alto', 'Cruce de poleas medio', 'Cruce de poleas bajo', 'Cruce unilateral (polea)'] },
  { id: 'press-militar', name: 'Press militar', day: 'push', main: 'hombro', also: ['triceps'], old: ['Press militar (barra)'] },
  { id: 'press-militar-mancuernas', name: 'Press militar con mancuernas', day: 'push', main: 'hombro', also: ['triceps'], old: ['Press militar (mancuerna)', 'Press Arnold (mancuerna)'] },
  { id: 'elevaciones-laterales', name: 'Elevaciones laterales', day: 'push', main: 'hombro', also: [], old: ['Elevaciones laterales (mancuerna)', 'Elevaciones laterales inclinadas'] },
  { id: 'elevaciones-laterales-polea', name: 'Elevaciones laterales en polea', day: 'push', main: 'hombro', also: [], old: ['Elevaciones laterales (polea)'] },
  { id: 'elevaciones-frontales', name: 'Elevaciones frontales', day: 'push', main: 'hombro', also: [], old: ['Elevaciones frontales (mancuerna)', 'Elevaciones frontales (barra)'] },
  { id: 'fondos', name: 'Fondos', day: 'push', main: 'triceps', also: ['pecho'], old: ['Fondos en paralelas'] },
  { id: 'fondos-asistidos', name: 'Fondos asistidos', day: 'push', main: 'triceps', also: ['pecho'], old: ['Fondos asistidos (máquina)', 'Fondos asistidos tríceps (máquina)'] },
  { id: 'triceps-cuerda', name: 'Tríceps en polea con cuerda', day: 'push', main: 'triceps', also: [], old: ['Jalón tríceps cuerda', 'Jalón tríceps cuerda (polea)'] },
  { id: 'triceps-barra', name: 'Tríceps en polea con barra', day: 'push', main: 'triceps', also: [], old: ['Jalón tríceps (barra recta)', 'Jalón tríceps (polea)'] },
  { id: 'triceps-unilateral', name: 'Tríceps en polea a una mano', day: 'push', main: 'triceps', also: [], old: ['Jalón tríceps unilateral', 'Extensión tríceps unilateral (polea arriba)', 'Patada de tríceps (polea)', 'Patada de tríceps (mancuerna)'] },
  { id: 'triceps-tras-nuca', name: 'Extensión de tríceps tras nuca', day: 'push', main: 'triceps', also: [], old: ['Extensión de tríceps por encima (mancuerna)', 'Extensión de tríceps por encima (polea)'] },
  { id: 'press-frances', name: 'Press francés', day: 'push', main: 'triceps', also: [], old: ['Press francés (barra Z)', 'Press francés (mancuerna)'] },

  // Espalda y bíceps
  { id: 'dominadas', name: 'Dominadas', day: 'pull', main: 'espalda', also: ['biceps'], old: [] },
  { id: 'jalon-pecho', name: 'Jalón al pecho', day: 'pull', main: 'espalda', also: ['biceps'], old: ['Jalón al pecho (polea)', 'Jalón tras nuca', 'Jalón agarre supino'] },
  { id: 'jalon-estrecho', name: 'Jalón con agarre estrecho', day: 'pull', main: 'espalda', also: ['biceps'], old: ['Jalón agarre estrecho (polea)', 'Jalón agarre estrecho'] },
  { id: 'jalon-unilateral', name: 'Jalón a una mano', day: 'pull', main: 'espalda', also: ['biceps'], old: ['Jalón unilateral (polea)'] },
  { id: 'remo-barra', name: 'Remo con barra', day: 'pull', main: 'espalda', also: ['trapecio', 'biceps'], old: ['Remo con barra', 'Remo T-bar'] },
  { id: 'remo-mancuerna', name: 'Remo con mancuerna', day: 'pull', main: 'espalda', also: ['trapecio', 'biceps'], old: ['Remo unilateral (mancuerna)'] },
  { id: 'remo-polea', name: 'Remo en polea', day: 'pull', main: 'espalda', also: ['trapecio', 'biceps'], old: ['Remo sentado (polea)', 'Remo agarre estrecho (polea)'] },
  { id: 'remo-maquina', name: 'Remo en máquina', day: 'pull', main: 'espalda', also: ['trapecio', 'biceps'], old: ['Remo en máquina', 'Remo Hammer (máquina)', 'Remo pecho apoyado (máquina)'] },
  { id: 'pullover', name: 'Pullover en polea', day: 'pull', main: 'espalda', also: [], old: ['Pullover en polea', 'Pulldown brazos rectos (polea)', 'Pullover (máquina)', 'Pullover (mancuerna)'] },
  { id: 'face-pull', name: 'Face pull', day: 'pull', main: 'trapecio', also: ['hombro'], old: ['Face pull', 'Face pull (polea)'] },
  { id: 'pajaros', name: 'Pájaros', day: 'pull', main: 'trapecio', also: ['hombro'], old: ['Pájaros (mancuerna)', 'Reverse fly (polea)'] },
  { id: 'remo-menton', name: 'Remo al mentón', day: 'pull', main: 'trapecio', also: ['hombro'], old: ['Remo al mentón (barra)', 'Remo al mentón (polea)'] },
  { id: 'curl-barra', name: 'Curl con barra', day: 'pull', main: 'biceps', also: ['antebrazo'], old: ['Curl bíceps (barra)', 'Curl bíceps (barra recta)', 'Curl bíceps (barra Z)'] },
  { id: 'curl-mancuernas', name: 'Curl con mancuernas', day: 'pull', main: 'biceps', also: ['antebrazo'], old: ['Curl alterno (mancuerna)', 'Curl inclinado (mancuerna)', 'Curl concentrado (mancuerna)', 'Curl concentrado', 'Curl spider'] },
  { id: 'curl-martillo', name: 'Curl martillo', day: 'pull', main: 'biceps', also: ['antebrazo'], old: ['Curl martillo (mancuerna)', 'Curl martillo'] },
  { id: 'curl-predicador', name: 'Curl predicador', day: 'pull', main: 'biceps', also: [], old: ['Curl predicador (barra Z)', 'Curl predicador (barra)', 'Curl predicador (máquina)'] },
  { id: 'curl-polea', name: 'Curl en polea', day: 'pull', main: 'biceps', also: [], old: ['Curl en polea baja', 'Curl en polea alta', 'Curl unilateral en polea'] },
  { id: 'antebrazo', name: 'Curl de antebrazo', day: 'pull', main: 'antebrazo', also: [], old: ['Curl de muñeca (barra)', 'Curl inverso (barra)', 'Curl inverso (mancuerna)'] },

  // Pierna
  { id: 'sentadilla', name: 'Sentadilla', day: 'legs', main: 'cuadriceps', also: ['gluteo'], old: ['Sentadilla (barra)'] },
  { id: 'sentadilla-frontal', name: 'Sentadilla frontal', day: 'legs', main: 'cuadriceps', also: ['gluteo'], old: ['Sentadilla frontal (barra)', 'Sentadilla frontal'] },
  { id: 'hack', name: 'Sentadilla hack', day: 'legs', main: 'cuadriceps', also: ['gluteo'], old: ['Sentadilla Hack (máquina)', 'Sissy squat'] },
  { id: 'prensa', name: 'Prensa', day: 'legs', main: 'cuadriceps', also: ['gluteo'], old: ['Prensa inclinada (máquina)', 'Prensa inclinada', 'Prensa horizontal', 'Prensa horizontal (máquina)'] },
  { id: 'extension-cuadriceps', name: 'Extensión de cuádriceps', day: 'legs', main: 'cuadriceps', also: [], old: ['Extensión de cuádriceps', 'Extensión de cuádriceps (máquina)'] },
  { id: 'zancadas', name: 'Zancadas', day: 'legs', main: 'cuadriceps', also: ['gluteo'], old: ['Zancadas (mancuerna)', 'Zancadas', 'Zancadas caminando', 'Step-up (mancuerna)', 'Step-up'] },
  { id: 'bulgara', name: 'Sentadilla búlgara', day: 'legs', main: 'cuadriceps', also: ['gluteo'], old: ['Split búlgaro (mancuerna)', 'Split búlgaro'] },
  { id: 'aductores', name: 'Aductores', day: 'legs', main: 'aductor', also: [], old: ['Aductores (máquina)'] },
  { id: 'peso-muerto-rumano', name: 'Peso muerto rumano', day: 'legs', main: 'femoral', also: ['gluteo', 'lumbar'], old: ['Peso muerto rumano (barra)', 'Peso muerto rumano (mancuerna)', 'Buenos días', 'Buenos días (barra)'] },
  { id: 'curl-femoral', name: 'Curl femoral', day: 'legs', main: 'femoral', also: [], old: ['Curl femoral tumbado (máquina)', 'Curl femoral sentado (máquina)', 'Curl femoral tumbado', 'Curl femoral sentado', 'Curl femoral unilateral'] },
  { id: 'hip-thrust', name: 'Hip thrust', day: 'legs', main: 'gluteo', also: ['femoral'], old: ['Hip thrust (barra)', 'Hip thrust (máquina)', 'Patada de glúteo (polea)', 'Patada de glúteo (máquina)'] },
  { id: 'abductores', name: 'Abductores', day: 'legs', main: 'gluteo', also: [], old: ['Abductores (máquina)'] },
  { id: 'gemelos', name: 'Gemelos', day: 'legs', main: 'gemelo', also: [], old: ['Elevación de gemelos de pie (máquina)', 'Elevación de gemelos sentado (máquina)', 'Gemelos de pie', 'Gemelos sentado', 'Gemelos en prensa'] },
]

export const DEFAULT_ROUTINES = {
  push: ['press-banca', 'press-inclinado-mancuernas', 'contractora', 'elevaciones-laterales', 'triceps-cuerda'],
  pull: ['jalon-pecho', 'remo-polea', 'face-pull', 'curl-barra', 'curl-martillo'],
  legs: ['sentadilla', 'prensa', 'peso-muerto-rumano', 'curl-femoral', 'gemelos'],
}

const byId = new Map(EXERCISES.map((exercise) => [exercise.id, exercise]))

export const getExercise = (id) => byId.get(id) ?? { id, name: id, main: null, also: [] }
export const routineLabel = (id) => ROUTINES.find((routine) => routine.id === id)?.label ?? 'Fuerza'

/** La rutina que toca: la siguiente a la última que hiciste. */
export function nextRoutine(sessions, date) {
  const last = sessions.findLast((s) => s.kind === 'strength' && s.routine && s.session_date < date)
  const index = ROUTINES.findIndex((r) => r.id === last?.routine)
  return ROUTINES[(index + 1) % ROUTINES.length].id
}
