/** Dónde hay caras en un fotograma. El detector (6 MB) solo se carga si hace falta, y trabaja en el ordenador. */
const FILES = ['face_detection_short.binarypb', 'face_detection_short_range.tflite', 'face_detection_full.binarypb', 'face_detection_full_range_sparse.tflite', 'face_detection_solution_simd_wasm_bin.js', 'face_detection_solution_simd_wasm_bin.wasm', 'face_detection_solution_simd_wasm_bin.data', 'face_detection_solution_wasm_bin.js', 'face_detection_solution_wasm_bin.wasm']
const found = import.meta.glob('/node_modules/@mediapipe/face_detection/face_detection_{short.binarypb,short_range.tflite,full.binarypb,full_range_sparse.tflite,solution_simd_wasm_bin.js,solution_simd_wasm_bin.wasm,solution_simd_wasm_bin.data,solution_wasm_bin.js,solution_wasm_bin.wasm}', { query: '?url', import: 'default' })

let detector = null
const load = () => (detector ??= (async () => {
  const urls = new Map(await Promise.all(FILES.map(async (name) => [name, await found[`/node_modules/@mediapipe/face_detection/${name}`]?.()])))
  await import('@mediapipe/face_detection')
  const model = new window.FaceDetection({ locateFile: (name) => { if (!urls.get(name)) console.warn('Falta', name); return urls.get(name) ?? name } })
  await model.setOptions({ model: 'full', minDetectionConfidence: 0.6, selfieMode: false })
  let answer = null
  model.onResults(({ detections }) => answer?.(detections))
  await model.initialize()
  return (canvas) => new Promise((resolve, reject) => { answer = resolve; model.send({ image: canvas }).catch(reject) })
})().catch((e) => { detector = null; throw e }))

let line = Promise.resolve()
/** [{ x, y, w, h }], centro y tamaño de 0 a 1, de la más grande a la más pequeña. */
export function facesIn(canvas) {
  const work = line.then(async () => (await (await load())(canvas)).map(({ boundingBox: b }) => ({ x: b.xCenter, y: b.yCenter, w: b.width, h: b.height })).filter((f) => f.w > 0.05).sort((a, b) => b.w * b.h - a.w * a.h))
  line = work.catch(() => {})
  return work
}
