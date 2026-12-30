/** Motor de vídeo (ffmpeg): crea los proxies fuera de la ventana, con la tarjeta gráfica si se puede y todos los núcleos si no. */
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')

// Por orden: NVIDIA, Intel, AMD, Windows y, si no hay otra cosa, el procesador.
const ENCODERS = [
  ['h264_nvenc', '-preset', 'p3', '-tune', 'hq', '-rc', 'vbr'], ['h264_qsv', '-preset', 'veryfast'], ['h264_amf', '-quality', 'speed'], ['h264_mf', '-hw_encoding', '1'],
  ['libx264', '-preset', 'veryfast'], ['libopenh264'], ['h264_mf'],
]

module.exports = ({ binary, folder, tell }) => {
  let encoder = null
  const jobs = new Set() // { id, child, stopped }
  // Dos a la vez en un equipo con sitio: leer 4K ocupa el procesador y la gráfica se queda esperando.
  const lanes = os.cpus().length >= 12 && os.totalmem() > 12e9 ? 2 : 1
  const waiting = []
  let busy = 0
  const turn = async (task) => {
    if (busy >= lanes) await new Promise((resolve) => waiting.push(resolve))
    else busy++
    try { return await task() } finally { if (waiting.length) waiting.shift()(); else busy-- }
  }

  /** Lanza ffmpeg sin quitarle sitio al editor. */
  const run = (args, { onLine, keep } = {}) => new Promise((resolve, reject) => {
    const child = spawn(binary, ['-hide_banner', '-nostdin', ...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    if (keep) keep.child = child
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* sin permiso: se queda como está */ }
    let log = ''
    const read = (chunk) => { const text = String(chunk); log = (log + text).slice(-6000); onLine?.(text) }
    child.stdout.on('data', read)
    child.stderr.on('data', read)
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve(log) : reject(Object.assign(new Error(keep?.stopped ? 'Cancelado' : log.trim().split('\n').at(-1) || `ffmpeg ${code}`), { log }))))
  })

  /** El primer codificador que funciona de verdad en este ordenador. */
  const pick = () => (encoder ??= (async () => {
    for (const option of ENCODERS) {
      try {
        await run(['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=25:d=0.2', '-vf', 'format=yuv420p', '-c:v', ...option, '-b:v', '4M', '-f', 'null', '-'])
        return option
      } catch { /* este no está */ }
    }
    encoder = null
    throw new Error('Este ordenador no puede crear proxies.')
  })())

  const fileOf = (id, master) => path.join(folder, `${id}${master ? '-completo' : ''}.mp4`)
  const checkId = (id) => { if (!/^[0-9a-f]{8,40}$/.test(id)) throw new Error('Archivo no válido.') }

  return {
    pick,
    /** `short`: lado corto. Con `master`, una copia a tamaño completo y mucha calidad, para lo que la ventana no sabe leer. */
    make(...args) { return turn(() => this.create(...args)) },
    async create(id, source, { short = 720, master = false } = {}) {
      checkId(id)
      const job = { id, child: null, stopped: false }
      jobs.add(job)
      const target = fileOf(id, master)
      const temporary = `${target}.tmp.mp4`
      try {
        await fsp.mkdir(folder, { recursive: true })
        const option = await pick()
        let total = 0
        let shown = -1
        const onLine = (text) => {
          const length = /Duration: (\d+):(\d+):([\d.]+)/.exec(text)
          if (length) total = Number(length[1]) * 3600 + Number(length[2]) * 60 + Number(length[3])
          const done = [...text.matchAll(/out_time_us=(\d+)/g)].at(-1)
          if (!done || !total) return
          const progress = Math.min(1, Number(done[1]) / 1e6 / total)
          if (progress - shown >= 0.005) { shown = progress; tell({ id, progress }) }
        }
        const size = Math.max(240, Math.min(1080, Math.round(short)))
        const filter = master ? "scale='trunc(iw/2)*2':'trunc(ih/2)*2',format=yuv420p" : `scale='if(gt(iw,ih),-2,${size})':'if(gt(iw,ih),${size},-2)':flags=bilinear,format=yuv420p`
        const rate = master ? ['-b:v', '90M', '-maxrate', '130M', '-bufsize', '180M', '-g', '25'] : ['-b:v', `${Math.round(6 * (size / 720) ** 2)}M`, '-g', '12', '-bf', '0']
        const convert = (decoder, scaling = filter) => run(['-y', ...decoder, '-i', source, '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1', '-vf', scaling, '-fps_mode', 'passthrough', '-c:v', ...option, ...rate, '-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-ar', '48000', '-video_track_timescale', '90000', '-movflags', '+faststart', '-progress', 'pipe:1', temporary], { onLine, keep: job })
        // De lo más rápido a lo más compatible. Si la gráfica no sabe leer un vídeo, falla al empezar y se pasa a lo siguiente.
        const ways = [[['-hwaccel', 'auto']], [[]]]
        // Con NVIDIA, leer, reducir y codificar sin sacar las imágenes de la tarjeta.
        if (option[0] === 'h264_nvenc' && !master) ways.unshift([['-hwaccel', 'cuda', '-hwaccel_output_format', 'cuda'], `scale_cuda='if(gt(iw,ih),-2,${size})':'if(gt(iw,ih),${size},-2)':format=yuv420p`])
        for (const [n, way] of ways.entries()) {
          try { await convert(...way); break } catch (error) { if (job.stopped || n === ways.length - 1) throw error }
        }
        await fsp.rename(temporary, target)
        return { path: target, size: (await fsp.stat(target)).size }
      } catch (error) {
        await fsp.rm(temporary, { force: true }).catch(() => {})
        throw error
      } finally {
        jobs.delete(job)
      }
    },
    /** El sonido de un archivo a 8 kHz y un canal, para comparar grabaciones. No lee la imagen. Se guarda: la segunda vez es al momento. null si no tiene. */
    async listen(id, source, store) {
      checkId(id)
      const target = path.join(store, `${id}.pcm`)
      const known = await fsp.readFile(target).catch(() => null)
      if (known) { fsp.utimes(target, new Date(), new Date()).catch(() => {}); return known }
      await fsp.mkdir(store, { recursive: true })
      const temporary = `${target}.${process.hrtime.bigint()}.tmp`
      const job = { id: `oido-${id}`, child: null, stopped: false }
      jobs.add(job)
      const timer = setTimeout(() => job.child?.kill(), 15 * 60000)
      try {
        // `first_pts=0`: si el sonido empieza algo más tarde que la imagen, se rellena para que los segundos cuadren.
        await run(['-v', 'error', '-y', '-i', source, '-map', '0:a:0', '-vn', '-sn', '-dn', '-af', 'aresample=8000:async=1:first_pts=0', '-ac', '1', '-f', 's16le', temporary], { keep: job })
        await fsp.rename(temporary, target)
        return await fsp.readFile(target)
      } catch (error) {
        await fsp.rm(temporary, { force: true }).catch(() => {})
        if (/matches no streams/i.test(error.log ?? error.message)) return null
        throw error
      } finally { clearTimeout(timer); jobs.delete(job) }
    },
    /** Borra lo que nadie ha usado en ese tiempo. */
    /** Una foto en JPEG, con su orientación. */
    photo: (source, target) => run(['-loglevel', 'error', '-y', '-i', source, '-frames:v', '1', '-update', '1', '-q:v', '2', target]),
    async tidy(store, days = 30) {
      for (const name of await fsp.readdir(store).catch(() => [])) {
        const file = path.join(store, name)
        const stat = await fsp.stat(file).catch(() => null)
        if (stat && Date.now() - stat.mtimeMs > days * 864e5) await fsp.rm(file, { force: true }).catch(() => {})
      }
    },
    /** Para uno o, sin `id`, todos. */
    stop(id) { for (const job of jobs) if (!id || job.id === id) { job.stopped = true; job.child?.kill() } },
    async drop(id) { checkId(id); this.stop(id); for (const master of [false, true]) await fsp.rm(fileOf(id, master), { force: true }).catch(() => {}) },
    available: () => fs.existsSync(binary),
  }
}
