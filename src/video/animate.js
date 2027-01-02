/** Animaciones de entrada y salida: `item.enter` y `item.exit` = { type, duration }. `text`: solo para textos (`shape`: y para formas). */
export const ANIMATIONS = [
  { id: 'rise', label: 'Subir por líneas', group: 'Títulos', text: true }, { id: 'words', label: 'Palabra a palabra', group: 'Títulos', text: true }, { id: 'letters', label: 'Letra a letra', group: 'Títulos', text: true },
  { id: 'focusing', label: 'Enfocar letras', group: 'Títulos', text: true }, { id: 'track', label: 'Juntar letras', group: 'Títulos', text: true }, { id: 'scramble', label: 'Descifrar', group: 'Títulos', text: true },
  { id: 'open', label: 'Abrirse', group: 'Títulos', text: true }, { id: 'type', label: 'Máquina de escribir', group: 'Títulos', text: true, shape: true },
  { id: 'settle', label: 'Posarse', group: 'De cine' }, { id: 'focus', label: 'Enfocar', group: 'De cine' }, { id: 'reveal', label: 'Descubrir', group: 'De cine' }, { id: 'glide', label: 'Deslizar suave', group: 'De cine' },
  { id: 'neon', label: 'Neón', group: 'De cine' }, { id: 'elastic', label: 'Elástico', group: 'De cine' }, { id: 'flip', label: 'Voltear', group: 'De cine' },
  { id: 'fade', label: 'Aparecer' }, { id: 'left', label: 'Desde la izquierda' }, { id: 'right', label: 'Desde la derecha' }, { id: 'up', label: 'Desde abajo' }, { id: 'down', label: 'Desde arriba' },
  { id: 'zoomin', label: 'Acercar' }, { id: 'zoomout', label: 'Alejar' }, { id: 'pop', label: 'Rebote' }, { id: 'slam', label: 'Golpe' }, { id: 'spin', label: 'Giro' },
]
/** Animación que se repite todo el rato: `item.loop` = { type, speed }. */
export const LOOPS = [
  { id: 'handheld', label: 'Cámara en mano', group: 'De cine' }, { id: 'kenburns', label: 'Ken Burns', group: 'De cine' }, { id: 'panleft', label: 'Paneo a la izquierda', group: 'De cine' }, { id: 'panright', label: 'Paneo a la derecha', group: 'De cine' },
  { id: 'closer', label: 'Acercar poco a poco', group: 'De cine' }, { id: 'farther', label: 'Alejar poco a poco', group: 'De cine' }, { id: 'spread', label: 'Abrir letras', group: 'De cine', text: true },
  { id: 'beat', label: 'Latido' }, { id: 'float', label: 'Flotar' }, { id: 'swing', label: 'Balanceo' }, { id: 'tremble', label: 'Temblor' }, { id: 'blink', label: 'Parpadeo' }, { id: 'turning', label: 'Dar vueltas' },
]
/** Las que valen para un vídeo o foto, un texto o una forma, por grupos: [[grupo, lista]]. */
export function animationsFor(list, kind) {
  const some = list.filter((a) => !a.text || kind === 'text' || (kind === 'shape' && a.shape))
  return [...new Set(some.map((a) => a.group ?? 'Básicas'))].map((group) => [group, some.filter((a) => (a.group ?? 'Básicas') === group)])
}

/**
 * Cómo se ve algo en un instante. dx, dy y blur, en partes del fotograma; sx estira a lo ancho; reveal, parte que se ve de izquierda a derecha.
 * Solo textos: letters (parte escrita), spacing (separación, en tamaños de letra), scramble (parte descifrada) y
 * parts { by: 'line' | 'word' | 'letter', p, spread, hide, pose(q) }: cada trozo con su propia entrada, uno detrás de otro.
 */
const STILL = { alpha: 1, dx: 0, dy: 0, scale: 1, angle: 0, letters: 1, blur: 0, sx: 1, reveal: 1, spacing: 0 }
const FAR = 0.3 // parte del fotograma que recorre al deslizarse
const soft = (p) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p)) // llega casi del todo enseguida y se posa: la curva de los títulos de cine
const quick = (p) => Math.min(1, p * 2.5)

/** `p` va de 0 (fuera) a 1 (en su sitio). */
function pose(type, p) {
  const away = (1 - p) ** 3 // rápido al principio y suave al llegar
  const left = 1 - soft(p)
  const parts = (by, spread, make, hide) => ({ ...STILL, parts: { by, p, spread, hide, pose: make } })
  switch (type) {
    case 'left': return { ...STILL, alpha: p, dx: -away * FAR }
    case 'right': return { ...STILL, alpha: p, dx: away * FAR }
    case 'up': return { ...STILL, alpha: p, dy: away * FAR }
    case 'down': return { ...STILL, alpha: p, dy: -away * FAR }
    case 'zoomin': return { ...STILL, alpha: p, scale: 1 - away * 0.5 }
    case 'zoomout': return { ...STILL, alpha: p, scale: 1 + away * 0.6 }
    // Se pasa un poco de tamaño y vuelve.
    case 'pop': return { ...STILL, scale: Math.max(0.01, 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2) }
    // Cae de golpe, sin aparecer poco a poco, y se hunde un pelo: un sello.
    case 'slam': return { ...STILL, scale: p < 0.6 ? 1.9 - 0.96 * (p / 0.6) ** 2 : 0.94 + 0.06 * ((p - 0.6) / 0.4) }
    case 'spin': return { ...STILL, alpha: p, scale: 1 - away * 0.6, angle: -away * 180 }
    case 'type': return { ...STILL, letters: p }
    case 'settle': return { ...STILL, alpha: quick(p), scale: 1 + left * 0.14, blur: left * 0.012 }
    case 'focus': return { ...STILL, alpha: quick(p), blur: away * 0.035, scale: 1 + away * 0.03 }
    case 'reveal': return { ...STILL, reveal: p < 0.5 ? 8 * p ** 4 : 1 - (2 - 2 * p) ** 4 / 2 }
    case 'glide': return { ...STILL, alpha: quick(p), dx: -left * 0.12, blur: left * 0.01 }
    // Tres chispazos y se queda encendido.
    case 'neon': return { ...STILL, alpha: p > 0.72 ? 1 : p < 0.08 || (p > 0.16 && p < 0.3) || (p > 0.42 && p < 0.5) ? 0.04 : p < 0.16 ? 0.5 : p < 0.42 ? 0.75 : 0.35 }
    case 'elastic': return { ...STILL, alpha: quick(p), scale: Math.max(0.01, 1 - Math.cos(p * Math.PI * 3.6) * (1 - p) ** 2.2 * (1 - p * 0.3)) }
    case 'flip': return { ...STILL, alpha: quick(p), sx: Math.max(0.01, Math.cos(left * Math.PI * 0.5)) }
    case 'rise': return parts('line', 0.35, (q) => ({ dy: 1.15 * (1 - soft(q)) }), true)
    case 'words': return parts('word', 1.2, (q) => ({ alpha: quick(q), dy: 0.35 * (1 - soft(q)), blur: 0.12 * (1 - soft(q)) }))
    case 'letters': return parts('letter', 1.6, (q) => ({ dy: 1.15 * (1 - soft(q)) }), true)
    case 'focusing': return parts('letter', 1.4, (q) => ({ alpha: q, blur: 0.3 * (1 - q) ** 2, scale: 1 + 0.25 * (1 - soft(q)) }))
    // Las letras crecen hasta salirse. En un título con el vídeo dentro, la plancha (`plate`) no se va hasta el final.
    case 'open': { const go = 1 - p; const plate = 1 - Math.min(1, Math.max(0, (go - 0.6) / 0.4)) ** 2; return { ...STILL, scale: 16 ** (go ** 1.7), alpha: plate, plate } }
    case 'track': return { ...STILL, alpha: Math.min(1, p * 1.6), spacing: left * 0.55, blur: left * 0.006 }
    case 'scramble': return { ...STILL, scramble: p }
    default: return { ...STILL, alpha: p }
  }
}

/** Vaivén que no se repite a la vista: tres ondas que no casan. */
const sway = (t, n) => (Math.sin(t * 1.7 + n) + 0.6 * Math.sin(t * 3.1 + n * 2.3) + 0.25 * Math.sin(t * 7.9 + n * 4.1)) / 1.85
function loopPose({ type, speed = 1 }, time, length) {
  const turn = time * speed * Math.PI * 2
  const part = Math.min(1, Math.max(0, time / length))
  const pan = Math.min(0.12, 0.05 * speed) // el margen que hay que ampliar para que no asome el borde
  switch (type) {
    case 'beat': return { scale: 1 + 0.07 * Math.max(0, Math.sin(turn * 1.5)) ** 2 }
    case 'float': return { dy: 0.012 * Math.sin(turn * 0.4) }
    case 'swing': return { angle: 4 * Math.sin(turn * 0.5) }
    case 'tremble': return { dx: 0.006 * Math.sin(turn * 7.3) * Math.cos(turn * 3.1), dy: 0.006 * Math.cos(turn * 6.1) * Math.sin(turn * 4.7), scale: 1.02 }
    case 'blink': return { alpha: 0.6 + 0.4 * Math.cos(turn) }
    case 'closer': return { scale: 1 + 0.2 * speed * part }
    case 'farther': return { scale: 1 + 0.2 * speed * (1 - part) }
    case 'turning': return { angle: (turn * 180) / Math.PI / 4 }
    case 'handheld': return { dx: 0.009 * sway(time * speed, 0), dy: 0.009 * sway(time * speed, 2.6), angle: 0.45 * sway(time * speed * 0.8, 5.2), scale: 1.045 }
    case 'kenburns': return { scale: 1 + pan * 2 + 0.12 * speed * part, dx: pan * (0.5 - part), dy: pan * 0.6 * (0.5 - part) }
    case 'panleft': return { scale: 1 + pan * 2, dx: pan * (2 * part - 1) } // la cámara va a la izquierda; la imagen, al revés
    case 'panright': return { scale: 1 + pan * 2, dx: pan * (1 - 2 * part) }
    case 'spread': return { spacing: 0.09 * speed * part }
    default: return {}
  }
}

/** Cómo se ve el elemento `time` segundos después de empezar. */
export function motion(item, time, length) {
  const base = item.stop ? nudge(item, appear(item, time, length), time) : appear(item, time, length)
  if (!item.loop) return base
  const loop = { ...STILL, ...loopPose(item.loop, time, length) }
  return { ...base, alpha: base.alpha * loop.alpha, dx: base.dx + loop.dx, dy: base.dy + loop.dy, scale: base.scale * loop.scale, angle: base.angle + loop.angle, spacing: base.spacing + loop.spacing }
}
/** Stop motion: en cada paso, las manos lo dejan casi en el mismo sitio. */
function nudge(item, pose, time) {
  const n = Math.round(time * item.stop)
  const off = (k) => { const v = Math.sin(n * 91.7 + k * 47.3 + (item.at ?? 0) * 13) * 43758.5453; return v - Math.floor(v) - 0.5 }
  const whole = item.size === undefined // ocupa todo el fotograma: se amplía un poco para que no asome el borde
  return { ...pose, dx: pose.dx + off(1) * 0.009, dy: pose.dy + off(2) * 0.007, angle: pose.angle + off(3) * (whole ? 0.7 : 2.2), scale: pose.scale * (whole ? 1.03 : 1) }
}
function appear({ enter, exit }, time, length) {
  if (!enter && !exit) return STILL
  const limit = length / (enter && exit ? 2 : 1)
  if (enter && time < Math.min(enter.duration, limit)) return pose(enter.type, Math.max(0, time / Math.min(enter.duration, limit)))
  if (exit && length - time < Math.min(exit.duration, limit)) return pose(exit.type, Math.max(0, (length - time) / Math.min(exit.duration, limit)))
  return STILL
}

const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&/'
/** Un texto a medio descifrar: las letras de delante ya están y las siguientes cambian sin parar. `from`: cuántas letras hay antes. */
export function scrambled(text, p, from, total, time) {
  const done = p * 1.25 * total
  const beat = Math.floor(time * 18)
  return [...text].map((letter, i) => {
    const n = from + i
    if (letter === ' ' || n < done - total * 0.25) return letter
    return n < done ? CODE[(n * 7919 + beat * 104729) % CODE.length] : ''
  }).join('')
}
