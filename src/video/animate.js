/** Animaciones de entrada y salida: `item.enter` y `item.exit` = { type, duration }. */
export const ANIMATIONS = [
  { id: 'fade', label: 'Aparecer' }, { id: 'left', label: 'Desde la izquierda' }, { id: 'right', label: 'Desde la derecha' }, { id: 'up', label: 'Desde abajo' }, { id: 'down', label: 'Desde arriba' },
  { id: 'zoomin', label: 'Acercar' }, { id: 'zoomout', label: 'Alejar' }, { id: 'pop', label: 'Rebote' }, { id: 'spin', label: 'Giro' }, { id: 'type', label: 'Máquina de escribir', text: true },
]
/** Animación que se repite todo el rato: `item.loop` = { type, speed }. */
export const LOOPS = [
  { id: 'beat', label: 'Latido' }, { id: 'float', label: 'Flotar' }, { id: 'swing', label: 'Balanceo' }, { id: 'tremble', label: 'Temblor' }, { id: 'blink', label: 'Parpadeo' }, { id: 'closer', label: 'Acercar poco a poco' }, { id: 'farther', label: 'Alejar poco a poco' }, { id: 'turning', label: 'Dar vueltas' },
]
const STILL = { alpha: 1, dx: 0, dy: 0, scale: 1, angle: 0, letters: 1 }
const FAR = 0.3 // parte del fotograma que recorre al deslizarse

/** `p` va de 0 (fuera) a 1 (en su sitio). */
function pose(type, p) {
  const away = (1 - p) ** 3 // rápido al principio y suave al llegar
  switch (type) {
    case 'left': return { ...STILL, alpha: p, dx: -away * FAR }
    case 'right': return { ...STILL, alpha: p, dx: away * FAR }
    case 'up': return { ...STILL, alpha: p, dy: away * FAR }
    case 'down': return { ...STILL, alpha: p, dy: -away * FAR }
    case 'zoomin': return { ...STILL, alpha: p, scale: 1 - away * 0.5 }
    case 'zoomout': return { ...STILL, alpha: p, scale: 1 + away * 0.6 }
    // Se pasa un poco de tamaño y vuelve.
    case 'pop': return { ...STILL, scale: Math.max(0.01, 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2) }
    case 'spin': return { ...STILL, alpha: p, scale: 1 - away * 0.6, angle: -away * 180 }
    case 'type': return { ...STILL, letters: p }
    default: return { ...STILL, alpha: p }
  }
}

function loopPose({ type, speed = 1 }, time, length) {
  const turn = time * speed * Math.PI * 2
  const part = Math.min(1, Math.max(0, time / length))
  switch (type) {
    case 'beat': return { scale: 1 + 0.07 * Math.max(0, Math.sin(turn * 1.5)) ** 2 }
    case 'float': return { dy: 0.012 * Math.sin(turn * 0.4) }
    case 'swing': return { angle: 4 * Math.sin(turn * 0.5) }
    case 'tremble': return { dx: 0.006 * Math.sin(turn * 7.3) * Math.cos(turn * 3.1), dy: 0.006 * Math.cos(turn * 6.1) * Math.sin(turn * 4.7), scale: 1.02 }
    case 'blink': return { alpha: 0.6 + 0.4 * Math.cos(turn) }
    case 'closer': return { scale: 1 + 0.2 * speed * part }
    case 'farther': return { scale: 1 + 0.2 * speed * (1 - part) }
    case 'turning': return { angle: (turn * 180) / Math.PI / 4 }
    default: return {}
  }
}

/** Cómo se ve el elemento `time` segundos después de empezar. */
export function motion(item, time, length) {
  const base = appear(item, time, length)
  if (!item.loop) return base
  const loop = { ...STILL, ...loopPose(item.loop, time, length) }
  return { ...base, alpha: base.alpha * loop.alpha, dx: base.dx + loop.dx, dy: base.dy + loop.dy, scale: base.scale * loop.scale, angle: base.angle + loop.angle }
}
function appear({ enter, exit }, time, length) {
  if (!enter && !exit) return STILL
  const limit = length / (enter && exit ? 2 : 1)
  if (enter && time < Math.min(enter.duration, limit)) return pose(enter.type, Math.max(0, time / Math.min(enter.duration, limit)))
  if (exit && length - time < Math.min(exit.duration, limit)) return pose(exit.type, Math.max(0, (length - time) / Math.min(exit.duration, limit)))
  return STILL
}
