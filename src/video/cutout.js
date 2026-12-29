/** Quitar el fondo: distinguir a las personas y retocar con la brocha. Todo en este ordenador. */
let segmenter = null
let loading = null
let problem = null

/** Prepara lo que hace falta si algún clip lo usa. Devuelve si es nuevo. */
export async function loadCutout(project) {
  if (segmenter || !([...project.clips, ...project.overlays].some((c) => c.cutout) || project.texts.some((t) => t.behind))) return false
  loading ??= (async () => {
    const [{ ImageSegmenter }, { default: loader }, { default: binary }] = await Promise.all([
      import('@mediapipe/tasks-vision'), import('@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'), import('@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'),
    ])
    segmenter = await ImageSegmenter.createFromOptions({ wasmLoaderPath: loader, wasmBinaryPath: binary }, { baseOptions: { modelAssetPath: '/personas.tflite', delegate: 'CPU' }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false })
  })()
  try {
    await loading
    problem = null
    return true
  } catch (e) {
    console.error('Quitar fondo:', e)
    loading = null // se podrá volver a intentar
    problem = new Error(navigator.onLine ? 'No se ha podido preparar «Quitar fondo». Cierra Editeitor, vuelve a abrirlo e inténtalo otra vez.' : 'No se ha podido preparar «Quitar fondo». La primera vez hace falta conexión.')
    throw problem
  }
}
/** Para exportar: mejor parar que sacar el vídeo con el fondo puesto. */
export async function requireCutout(project) {
  await loadCutout(project)
}

export const SIDE = 256
let input = null
const recent = new Map() // último fotograma de cada clip → su recorte
/** Dónde hay una persona: SIDE × SIDE valores de 0 a 1, o null si aún no está listo. */
export function personIn(frame, clip) {
  if (!segmenter) return null
  const old = recent.get(clip.id)
  if (old && frame.at !== undefined && old.at === frame.at && old.media === clip.media && old.stable === clip.stable) return old.mask
  input ??= new OffscreenCanvas(SIDE, SIDE)
  const context = input.getContext('2d', { alpha: false, willReadFrequently: true })
  frame.draw(context, 0, 0, SIDE, SIDE)
  let mask = null
  segmenter.segment(input, (result) => { mask = result.confidenceMasks?.at(-1)?.getAsFloat32Array().slice() ?? null })
  recent.delete(clip.id)
  recent.set(clip.id, { at: frame.at, media: clip.media, stable: clip.stable, mask })
  if (recent.size > 4) recent.delete(recent.keys().next().value)
  return mask
}

/* ── Brocha ── */
const painted = new WeakMap() // trazos → lienzo
/** Lienzo con lo pintado: rojo, lo que se queda; verde, lo que se quita. */
export function brushOf(strokes, ratio) {
  const known = painted.get(strokes)
  if (known) return known
  const canvas = new OffscreenCanvas(640, Math.max(16, Math.round(640 / ratio)))
  const context = canvas.getContext('2d')
  context.lineCap = context.lineJoin = 'round'
  for (const { erase, size, points } of strokes) {
    context.strokeStyle = erase ? '#0f0' : '#f00'
    context.lineWidth = size * canvas.width
    context.beginPath()
    points.forEach(([x, y], i) => context[i ? 'lineTo' : 'moveTo'](x * canvas.width, y * canvas.height))
    if (points.length === 1) context.lineTo(points[0][0] * canvas.width + 0.01, points[0][1] * canvas.height)
    context.stroke()
  }
  painted.set(strokes, canvas)
  return canvas
}
