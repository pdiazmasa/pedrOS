/** Trabajo de fondo (miniaturas, fichas, copias ligeras): espera mientras reproduces, exportas o tocas algo. */
const CALM = 600 // ms sin tocar nada
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let holds = 0
let last = 0
let waiting = 0 // tareas cortas pendientes
let chain = Promise.resolve()

export const touch = () => { last = performance.now() }

/** Para el fondo hasta que se llame a la función que devuelve. */
export function hold() {
  let held = true
  holds++
  return () => { if (held) { held = false; holds--; touch() } }
}

/** Tarea corta: van de una en una. */
export function quick(task) {
  waiting++
  const next = chain.then(async () => {
    while (holds || performance.now() - last < CALM) await sleep(80)
    return task()
  }).finally(() => { waiting-- })
  chain = next.catch(() => {})
  return next
}

/** Para tareas ligeras: solo espera a que acabes de reproducir o exportar. `urgent`: devuelve true si hay que seguir de todos modos. */
export async function pause(urgent = () => false) {
  while (holds && !urgent()) await sleep(80)
}

/** Para los proxies: hay que acabarlos cuanto antes. Solo paran al reproducir o exportar, y aflojan mientras tocas algo. */
export async function steadily() {
  while (holds) await sleep(80)
  if (performance.now() - last < 250) await sleep(12)
}

/** Para las tareas largas: se llama a cada paso y espera a que no haya nada más importante. */
export async function calm() {
  while (holds || waiting || performance.now() - last < CALM) await sleep(80)
}
