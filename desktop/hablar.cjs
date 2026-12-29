/**
 * Lee textos en voz alta (Supertonic 3 con sherpa-onnx). Va en un proceso aparte: usa mucha memoria y, si falla, no tira el programa.
 * Recibe { model, folder, parts: [{ text, gap }], voice, speed, language, out } y contesta { stage, progress }, { done, marks } o { error }.
 */
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { Readable, Transform } = require('stream')
const { pipeline } = require('stream/promises')
const unbzip2 = require('unbzip2-stream')

const say = (message) => process.send(message)
const FILES = ['duration_predictor.int8.onnx', 'text_encoder.int8.onnx', 'vector_estimator.int8.onnx', 'vocoder.int8.onnx', 'tts.json', 'unicode_indexer.bin', 'voice.bin', 'LICENSE']

/** Saca del .tar los archivos de FILES. */
function untar(folder) {
  let rest = Buffer.alloc(0)
  let left = 0 // bytes que faltan del archivo actual
  let skip = 0 // relleno hasta el siguiente bloque
  let out = null
  return new Transform({
    transform(chunk, _, next) {
      let data = rest.length ? Buffer.concat([rest, chunk]) : chunk
      rest = Buffer.alloc(0)
      while (data.length) {
        if (left) { const part = data.subarray(0, left); if (out) fs.writeSync(out, part); left -= part.length; data = data.subarray(part.length); if (!left && out) { fs.closeSync(out); out = null } continue }
        if (skip) { const n = Math.min(skip, data.length); skip -= n; data = data.subarray(n); continue }
        if (data.length < 512) { rest = Buffer.from(data); break }
        const head = data.subarray(0, 512)
        data = data.subarray(512)
        const name = path.basename(head.toString('utf8', 0, 100).replace(/\0.*$/s, ''))
        left = parseInt(head.toString('ascii', 124, 136).replace(/\0.*$/s, '').trim(), 8) || 0
        skip = (512 - (left % 512)) % 512
        const file = head[156] === 48 || head[156] === 0
        if (left && file && FILES.includes(name)) out = fs.openSync(path.join(folder, name), 'w')
      }
      next()
    },
  })
}

/** Se descarga una vez (unos 130 MB) y se comprueba que ha llegado entera. */
async function install({ url, sha256, size }, folder) {
  if (fs.existsSync(folder)) return
  const temporary = `${folder}.tmp`
  fs.rmSync(temporary, { recursive: true, force: true })
  fs.mkdirSync(temporary, { recursive: true })
  say({ stage: 'model', progress: 0 })
  const response = await fetch(url).catch(() => null)
  if (!response?.ok) throw new Error('No se ha podido bajar la voz. ¿Hay conexión?')
  const total = Number(response.headers.get('content-length')) || size
  const hash = crypto.createHash('sha256')
  let [done, shown] = [0, 0]
  const count = new Transform({ transform(chunk, _, next) { hash.update(chunk); done += chunk.length; if (done - shown > total / 100) { shown = done; say({ stage: 'model', progress: Math.min(1, done / total) }) } next(null, chunk) } })
  await pipeline(Readable.fromWeb(response.body), count, unbzip2(), untar(temporary).resume())
  if (hash.digest('hex') !== sha256 || FILES.some((f) => !fs.existsSync(path.join(temporary, f)))) { fs.rmSync(temporary, { recursive: true, force: true }); throw new Error('La voz ha llegado incompleta. Inténtalo de nuevo.') }
  fs.renameSync(temporary, folder)
}

function wav(samples, rate) {
  const head = Buffer.alloc(44)
  const data = Buffer.alloc(samples.length * 2)
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.max(-1, Math.min(1, samples[i])) * 32767 | 0, i * 2)
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22)
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}

process.once('message', async ({ model, folder, parts, voice, speed, language, out, threads }) => {
  try {
    await install(model, folder)
    say({ stage: 'speech', progress: 0 })
    const { OfflineTts } = require('sherpa-onnx-node')
    const at = (file) => path.join(folder, file)
    const tts = new OfflineTts({
      model: { supertonic: { durationPredictor: at(FILES[0]), textEncoder: at(FILES[1]), vectorEstimator: at(FILES[2]), vocoder: at(FILES[3]), ttsJson: at(FILES[4]), unicodeIndexer: at(FILES[5]), voiceStyle: at(FILES[6]) }, numThreads: threads, provider: 'cpu', debug: 0 },
      maxNumSentences: 1,
    })
    const rate = tts.sampleRate
    const pieces = []
    const marks = []
    let length = 0
    for (const [i, { text, gap }] of parts.entries()) {
      const { samples } = tts.generate({ text, sid: voice, speed, enableExternalBuffer: false, generationConfig: { sid: voice, speed, numSteps: 10, extra: { lang: language } } })
      // Sin el silencio que trae delante y detrás: las pausas las ponemos nosotros.
      let [a, b] = [0, samples.length]
      while (a < b && Math.abs(samples[a]) < 0.004) a++
      while (b > a && Math.abs(samples[b - 1]) < 0.004) b--
      if (b <= a) throw new Error(`No se ha podido leer «${text.slice(0, 60)}».`)
      a = Math.max(0, a - Math.round(rate * 0.02)); b = Math.min(samples.length, b + Math.round(rate * 0.05))
      const part = samples.slice(a, b)
      marks.push([length / rate, (length + part.length) / rate])
      const quiet = i < parts.length - 1 ? Math.round((rate * gap) / speed) : 0
      pieces.push(part, new Float32Array(quiet))
      length += part.length + quiet
      say({ stage: 'speech', progress: (i + 1) / parts.length })
    }
    const all = new Float32Array(length)
    let n = 0
    for (const p of pieces) { all.set(p, n); n += p.length }
    // Todas las voces al mismo volumen, cerca de lo normal en una locución.
    let peak = 0.05
    for (const v of all) peak = Math.max(peak, Math.abs(v))
    for (let i = 0; i < all.length; i++) all[i] *= 0.8 / peak
    fs.writeFileSync(out, wav(all, rate))
    process.send({ done: true, marks }, () => process.exit(0))
  } catch (error) {
    process.send({ error: error.message }, () => process.exit(1))
  }
})
