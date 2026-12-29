/**
 * Editeitor para Windows: una ventana que carga el editor de pedrOS y le da acceso a las carpetas que elijas.
 * El editor se actualiza con la web; esto solo cambia si hace falta algo nuevo del ordenador.
 */
const { app, BrowserWindow, dialog, ipcMain, Menu, powerSaveBlocker, shell } = require('electron')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const net = require('node:net')
const { fork, spawn } = require('node:child_process')

// Los datos siguen donde estaban cuando el programa se llamaba Editator: ahí están los proxies y los permisos.
if (app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', path.join(app.getPath('appData'), 'Editator'))
const HOME = (!app.isPackaged && process.env.EDITATOR_URL) || 'https://pedroserp.vercel.app'
const ORIGIN = new URL(HOME).origin
const PROJECT = '.editator'
const VIDEO = ['.mp4', '.mov', '.mkv', '.webm', '.m4v']
const AUDIO = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac']
const IMAGE = ['.png', '.jpg', '.jpeg', '.webp', '.heic', '.heif']
const LUT = ['.cube']
const PAPERS = ['.docx', '.txt', '.md']
const kindOf = (file) => { const ext = path.extname(file).toLowerCase(); return VIDEO.includes(ext) ? 'video' : AUDIO.includes(ext) ? 'audio' : IMAGE.includes(ext) ? 'image' : LUT.includes(ext) ? 'lut' : null }
const MAX_READ = 64 * 1024 * 1024

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
/* ── Ajustes del programa: { gpu: 'fast' | 'auto' } ── */
const settingsFile = () => path.join(app.getPath('userData'), 'ajustes.json')
const settings = () => { try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) } catch { return {} } }
// En un portátil con dos gráficas, Windows daría la integrada: se pide la potente.
if (settings().gpu !== 'auto') app.commandLine.appendSwitch('force_high_performance_gpu')
if (!app.requestSingleInstanceLock()) app.quit()

let window = null

const resource = (...names) => path.join(app.isPackaged ? process.resourcesPath : __dirname, ...names)
const send = (name, value) => window?.webContents.send(`editator:${name}`, value)
const proxies = () => path.join(app.getPath('userData'), 'proxies')
const heard = () => path.join(app.getPath('userData'), 'oidos')
const mattes = () => path.join(app.getPath('userData'), 'recortes')
let blocker = null // mientras se trabaja en algo largo
const video = require('./video.cjs')({ binary: resource('ffmpeg', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'), get folder() { return proxies() }, tell: (value) => send('proxy', value) })
const chat = require('./chat.cjs')({
  get folder() { return path.join(app.getPath('userData'), 'chat') },
  get server() { return { command: process.execPath, args: [resource('claude', 'server', 'index.js')], env: { ELECTRON_RUN_AS_NODE: '1', EDITATOR_DATA: app.getPath('userData') } } },
  tell: (value) => send('chat', value),
})

/* ── Qué puede leer: solo carpetas y archivos que has elegido tú ── */
const allowedFile = () => path.join(app.getPath('userData'), 'permitido.json')
let allowed = null
function permissions() {
  if (!allowed) {
    try { allowed = new Set(JSON.parse(fs.readFileSync(allowedFile(), 'utf8'))) } catch { allowed = new Set() }
  }
  return allowed
}
function allow(target) {
  permissions().add(path.resolve(target))
  fs.writeFileSync(allowedFile(), JSON.stringify([...allowed]))
}
async function check(target) {
  if (typeof target !== 'string' || !path.isAbsolute(target)) throw new Error('Ruta no válida.')
  const inside = (file) => [...permissions(), proxies(), mattes()].some((root) => {
    const relative = path.relative(root, file)
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
  })
  const plain = path.resolve(target)
  if (!inside(plain)) throw new Error('Editeitor no tiene permiso para esa carpeta.')
  return plain
}

/* ── Lectura por trozos, con el archivo abierto mientras se usa ── */
const opened = new Map() // ruta → { handle, timer }
async function handleOf(file) {
  let entry = opened.get(file)
  if (!entry) {
    entry = { handle: fsp.open(file, 'r'), timer: null }
    opened.set(file, entry)
    entry.handle.catch(() => opened.delete(file))
  }
  clearTimeout(entry.timer)
  entry.timer = setTimeout(async () => { opened.delete(file); (await entry.handle).close().catch(() => {}) }, 30000)
  return entry.handle
}

/** Da permiso para esos archivos y devuelve sus datos. */
const picked = (files) => Promise.all(files.map(async (file) => {
  allow(file)
  const stat = await fsp.stat(file)
  return { path: file, name: path.basename(file), size: stat.size, modified: stat.mtimeMs, kind: kindOf(file) }
}))
async function list(folder, depth = 4) {
  const found = []
  for (const item of await fsp.readdir(folder, { withFileTypes: true }).catch(() => [])) {
    if (item.name.startsWith('.')) continue
    const full = path.join(folder, item.name)
    if (item.isDirectory()) { if (depth > 0) found.push(...await list(full, depth - 1)) } else {
      const kind = kindOf(item.name)
      if (!kind) continue
      const stat = await fsp.stat(full).catch(() => null)
      if (stat?.size) found.push({ path: full, name: item.name, size: stat.size, modified: stat.mtimeMs, kind })
    }
    if (found.length >= 2000) break
  }
  return found
}

/** Carpeta de Google Drive de este ordenador, si está instalado. */
function drive() {
  for (const letter of 'GHIJKLMNOPQRSTUVWXYZDEF') {
    for (const name of ['Mi unidad', 'My Drive']) {
      const folder = `${letter}:\\${name}`
      if (process.platform === 'win32' && fs.existsSync(folder)) return folder
    }
  }
  return null
}

const cleanName = (name) => String(name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 100) || 'Proyecto'

/* ── Exportaciones: se escriben en un archivo aparte y se renombran al acabar ── */
const exportsOpen = new Map()
let counter = 0

/* ── Voz a texto, en este ordenador (whisper.cpp) ── */
const MODEL = {
  name: 'ggml-large-v3-turbo-q5_0.bin',
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin',
  sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2',
}
const engine = (file) => path.join(app.isPackaged ? process.resourcesPath : __dirname, 'whisper', file)
let listening = null // { control, child }
const tell = (stage, progress) => window?.webContents.send('editator:transcribing', { stage, progress })

/** Se descarga una vez (unos 570 MB) y se comprueba que ha llegado entero. */
async function model(signal) {
  const folder = path.join(app.getPath('userData'), 'modelos')
  const file = path.join(folder, MODEL.name)
  if (fs.existsSync(file)) return file
  await fsp.mkdir(folder, { recursive: true })
  tell('model', 0)
  const response = await fetch(MODEL.url, { signal })
  if (!response.ok) throw new Error('No se ha podido descargar el reconocedor de voz.')
  const total = Number(response.headers.get('content-length')) || 574e6
  const hash = crypto.createHash('sha256')
  const temporary = `${file}.tmp`
  const out = await fsp.open(temporary, 'w')
  let done = 0
  let shown = 0
  try {
    for await (const chunk of response.body) {
      await out.write(chunk)
      hash.update(chunk)
      done += chunk.length
      if (done - shown > total / 200) { shown = done; tell('model', Math.min(1, done / total)) }
    }
    await out.close()
    if (hash.digest('hex') !== MODEL.sha256) throw new Error('El reconocedor de voz ha llegado incompleto. Inténtalo de nuevo.')
    await fsp.rename(temporary, file)
  } catch (error) {
    await out.close().catch(() => {})
    await fsp.rm(temporary, { force: true })
    throw error
  }
  return file
}

/** `samples`: sonido mono a 16 kHz (Int16). Devuelve [{ w, in, out }], una entrada por palabra. */
async function transcribe(samples, language) {
  if (listening) throw new Error('Ya se están creando unos subtítulos.')
  const control = new AbortController()
  listening = { control, child: null }
  const folder = await fsp.mkdtemp(path.join(os.tmpdir(), 'editator-'))
  try {
    const weights = await model(control.signal)
    tell('speech', 0)
    const data = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength)
    const head = Buffer.alloc(44)
    head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16)
    head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(16000, 24); head.writeUInt32LE(32000, 28)
    head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40)
    await fsp.writeFile(path.join(folder, 'voz.wav'), Buffer.concat([head, data]))
    const threads = Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2)))
    const args = ['-m', weights, '-f', 'voz.wav', '-l', language === 'en' ? 'en' : 'es', '-t', String(threads), '-ml', '1', '-sow', '-sns', '-mc', '0', '-oj', '-of', 'voz', '-pp', '-np']
    if (fs.existsSync(engine('vad.bin'))) args.push('--vad', '-vm', engine('vad.bin'))
    await new Promise((resolve, reject) => {
      const child = spawn(engine(process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli'), args, { cwd: folder, windowsHide: true })
      listening.child = child
      let log = ''
      const read = (chunk) => {
        log = (log + chunk).slice(-4000)
        const last = [...String(chunk).matchAll(/progress\s*=\s*(\d+)%/g)].at(-1)
        if (last) tell('speech', Number(last[1]) / 100)
      }
      child.stdout.on('data', read)
      child.stderr.on('data', read)
      child.on('error', reject)
      child.on('close', (code) => {
        if (control.signal.aborted) reject(new Error('Cancelado'))
        else if (code) reject(new Error(`El reconocedor de voz ha fallado (${code}). ${log.trim().split('\n').at(-1) ?? ''}`))
        else resolve()
      })
    })
    const { transcription } = JSON.parse(await fsp.readFile(path.join(folder, 'voz.json'), 'utf8'))
    return transcription.map(({ text, offsets }) => ({ w: text.trim(), in: offsets.from / 1000, out: offsets.to / 1000 })).filter((word) => word.w)
  } catch (error) {
    if (control.signal.aborted) throw new Error('Cancelado')
    throw error
  } finally {
    listening = null
    await fsp.rm(folder, { recursive: true, force: true }).catch(() => {})
  }
}

/* ── Texto a voz, en este ordenador (hablar.cjs) ── */
const VOICE = {
  url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2',
  sha256: '82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427',
  size: 128774318,
}
let speaking = null
/** Lee `parts` y deja el sonido en `out`. Devuelve cuándo empieza y acaba cada una. */
function speak(parts, { voice, speed, language }, out) {
  if (speaking) throw new Error('Ya se está leyendo un texto.')
  return new Promise((resolve, reject) => {
    const child = fork(path.join(__dirname, 'hablar.cjs'), { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] })
    speaking = child
    let log = ''
    child.stderr.on('data', (chunk) => { log = (log + chunk).slice(-2000) })
    let answer = null
    child.on('message', (message) => { if (message.stage) window?.webContents.send('editator:speaking', message); else answer = message })
    child.on('error', (error) => { answer = { error: error.message } })
    child.on('close', () => {
      speaking = null
      if (answer?.done) resolve(answer.marks)
      else { console.error('Voz:', answer?.error, log); reject(new Error(answer?.error ?? 'No se ha podido leer el texto.')) }
    })
    child.send({ model: VOICE, folder: path.join(app.getPath('userData'), 'modelos', 'voz-3'), parts, voice, speed, language, out, threads: Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2))) })
  })
}

/* ── Recortar personas y objetos (recortar.cjs) ── */
const EDGE = { url: 'https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.onnx', sha256: '88d4531297118f595bf2fd60f6f566aec2e559393802d1f436c380f0cbbd2828', size: 14975696 }
let cutter = null // { child, waiting, count, timer }
/** Pide algo al proceso que recorta. Se queda abierto un rato: marcar con varios clics contesta al momento. */
function askCutter(what) {
  if (!cutter) {
    const child = fork(path.join(__dirname, 'recortar.cjs'), { windowsHide: true, serialization: 'advanced', stdio: ['ignore', 'ignore', 'pipe', 'ipc'] })
    const own = { child, waiting: new Map(), count: 0, timer: null, log: '' }
    cutter = own
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* sin permiso: se queda como está */ }
    child.stderr.on('data', (chunk) => { own.log = (own.log + chunk).slice(-3000) })
    child.on('message', (message) => {
      if (message.stage) { send('cutting', message); return }
      if (!message.id) { console.log('Recorte:', message.engine ?? message.note); if (message.engine) own.engine = message.engine; return }
      const [resolve, reject] = own.waiting.get(message.id)
      own.waiting.delete(message.id)
      if (message.error) reject(new Error(message.error)); else resolve({ ...message.result, engine: own.engine })
      if (!own.waiting.size) own.timer = setTimeout(() => child.kill(), 180000)
    })
    child.on('error', (error) => { own.log = error.message })
    child.on('close', () => {
      clearTimeout(own.timer)
      if (cutter === own) cutter = null
      if (own.waiting.size && !own.stopped) console.error('Recorte:', own.log)
      for (const [, reject] of own.waiting.values()) reject(new Error(own.stopped ? 'Cancelado' : 'El recorte se ha cerrado solo. Puede que falte memoria: cierra otros programas e inténtalo otra vez.'))
    })
    child.send({ start: { models: resource('recorte'), edge: EDGE, store: path.join(app.getPath('userData'), 'modelos', 'recorte'), ffmpeg: resource('ffmpeg', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg') } })
  }
  const own = cutter
  clearTimeout(own.timer)
  return new Promise((resolve, reject) => { const id = ++own.count; own.waiting.set(id, [resolve, reject]); own.child.send({ id, ...what }) })
}
const unit = (v) => typeof v === 'number' && v >= 0 && v <= 1
const isMask = (runs) => Array.isArray(runs) && runs.length < 20000 && runs.every((n) => Number.isInteger(n) && n >= 0) && runs.reduce((a, b) => a + b, 0) === 65536
const isSize = ({ width, height }) => [width, height].every((v) => Number.isFinite(v) && v >= 16 && v <= 16384)
/** La copia en JPEG de una foto que ni la ventana ni el recorte saben leer. Se convierte una vez. */
async function photoFile(source) {
  const stat = await fsp.stat(source)
  const folder = path.join(app.getPath('userData'), 'fotos')
  const target = path.join(folder, `${crypto.createHash('sha1').update(`${source}|${stat.size}|${stat.mtimeMs}`).digest('hex')}.jpg`)
  if (!fs.existsSync(target)) {
    await fsp.mkdir(folder, { recursive: true })
    const temporary = target.replace('.jpg', `.${process.pid}-${Date.now()}.tmp.jpg`)
    try { await video.photo(source, temporary); await fsp.rename(temporary, target) } finally { await fsp.rm(temporary, { force: true }) }
  }
  fsp.utimes(target, new Date(), new Date()).catch(() => {})
  return target
}
const readable = async (file) => { const source = await check(file); return /\.hei[cf]$/i.test(source) ? photoFile(source) : source }
const matteFile = (id, ext = 'mp4') => { if (!/^[0-9a-f]{12,40}$/.test(id)) throw new Error('Recorte no válido.'); return path.join(mattes(), `${id}.${ext}`) }

/* ── Claude: el complemento (claude/server/index.js) habla con el editor por un canal local de Windows ── */
const connectionFile = () => path.join(app.getPath('userData'), 'conexion.json')
const questions = new Map() // peticiones que está atendiendo el editor
let asked = 0

function ask(name, args) {
  return new Promise((resolve, reject) => {
    if (!window || new URL(window.webContents.getURL()).origin !== ORIGIN) { reject(new Error('El editor no está cargado.')); return }
    const id = ++asked
    const timer = setTimeout(() => { questions.delete(id); reject(new Error('El editor no ha contestado. ¿Has iniciado sesión en Editeitor?')) }, 110000)
    questions.set(id, { resolve, reject, timer })
    window.webContents.send('editator:request', { id, name, args })
  })
}

function listen() {
  const pipe = process.platform === 'win32' ? `\\\\.\\pipe\\editator-${crypto.randomUUID()}` : path.join(app.getPath('userData'), 'canal.sock')
  // Solo quien pueda leer este archivo de tu usuario conoce la clave.
  const token = crypto.randomBytes(32).toString('hex')
  if (process.platform !== 'win32') fs.rmSync(pipe, { force: true })
  const server = net.createServer((socket) => {
    let text = ''
    socket.setEncoding('utf8')
    socket.on('error', () => {})
    socket.on('data', async (chunk) => {
      text += chunk
      if (text.length > 5e6) { socket.destroy(); return }
      const end = text.indexOf('\n')
      if (end < 0) return
      let answer
      try {
        const request = JSON.parse(text.slice(0, end))
        text = ''
        if (request.token !== token) { socket.destroy(); return }
        answer = { result: await ask(String(request.name), request.args ?? {}) }
      } catch (error) {
        answer = { error: error.message }
      }
      socket.end(`${JSON.stringify(answer)}\n`)
    })
  })
  server.on('error', (error) => console.error('Canal:', error))
  server.listen(pipe, () => fs.writeFileSync(connectionFile(), JSON.stringify({ pipe, token }), { mode: 0o600 }))
}

const actions = {
  /** Respuesta del editor a una petición de Claude. */
  async answer(_, id, result, error) {
    const question = questions.get(id)
    if (!question) return
    questions.delete(id)
    clearTimeout(question.timer)
    if (error) question.reject(new Error(String(error)))
    else question.resolve(result)
  },
  /** Abre el complemento con la app de Claude, que pregunta si quieres instalarlo. */
  async connectClaude() {
    const file = path.join(app.isPackaged ? process.resourcesPath : __dirname, 'editator.mcpb')
    // Se copia fuera del programa para que se pueda elegir a mano si Claude no lo abre.
    const copy = path.join(app.getPath('downloads'), 'Editeitor para Claude.mcpb')
    await fsp.copyFile(file, copy)
    const problem = await shell.openPath(copy)
    if (problem) shell.showItemInFolder(copy)
    return !problem
  },
  async transcribe(_, samples, language) {
    if (!(samples instanceof Int16Array) || !samples.length) throw new Error('No hay sonido.')
    return transcribe(samples, language)
  },
  /** El sonido de un archivo, en 16 bits y a 8 kHz. */
  async listen(_, id, file) { return video.listen(id, await check(file), heard()) },
  /** Qué se recortaría en un fotograma con esos clics: { mask, alpha, width, height }. */
  async markCut(_, file, { time, points = [], box = null, prior = null, whole = true, ...size }) {
    if (!(time >= 0) || !isSize(size) || points.length > 60 || !points.every((p) => unit(p[0]) && unit(p[1])) || (box && !(box.length === 4 && box.every(unit))) || (prior && !isMask(prior))) throw new Error('Marca no válida.')
    return askCutter({ mark: { file: await readable(file), time, points, box, prior, whole, width: size.width, height: size.height } })
  },
  /** Recorta el clip entero. Sin `marks`, a todas las personas. Deja un vídeo en grises y los instantes de sus fotogramas. */
  async cut(_, id, file, { from, to, fps, marks = [], ...size }) {
    if (!(from >= 0 && to > from && to - from < 3600 && fps > 0 && fps <= 480) || !isSize(size) || marks.length > 40 || !marks.every((m) => m.t >= 0 && isMask(m.mask))) throw new Error('Recorte no válido.')
    const [out, times] = [matteFile(id), matteFile(id, 'json')]
    await fsp.mkdir(mattes(), { recursive: true })
    const plain = await readable(file)
    const option = await video.pick()
    const work = (encoder) => askCutter({ cut: { file: plain, from, to, fps, marks, width: size.width, height: size.height, out, times, encoder } })
    return work(option)
  },
  async stopCut() { if (cutter) { cutter.stopped = true; cutter.child.kill() } },
  /** Un recorte ya hecho, o null si no está en este ordenador. */
  async matte(_, id) {
    const file = matteFile(id)
    const stat = await fsp.stat(file).catch(() => null)
    const info = stat && await fsp.readFile(matteFile(id, 'json'), 'utf8').then(JSON.parse, () => null)
    if (!info) return null
    for (const one of [file, matteFile(id, 'json')]) fsp.utimes(one, new Date(), new Date()).catch(() => {}) // se borran los que nadie usa en meses
    return { ...info, path: file, size: stat.size }
  },
  /** Que el ordenador no se duerma mientras se trabaja. */
  async awake(_, on) {
    if (on && blocker === null) blocker = powerSaveBlocker.start('prevent-app-suspension')
    if (!on && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null }
  },
  /** Lee un texto y lo guarda en la carpeta del proyecto. Sin carpeta, solo devuelve el sonido. */
  async speak(_, folder, name, parts, { voice, speed, language } = {}) {
    if (!Array.isArray(parts) || !parts.length || parts.length > 400 || parts.some((p) => typeof p?.text !== 'string' || !p.text || p.text.length > 5000 || !(p.gap >= 0 && p.gap < 10))) throw new Error('Texto no válido.')
    if (!Number.isInteger(voice) || voice < 0 || voice > 9 || !(speed >= 0.5 && speed <= 2) || !/^[a-z]{2}$/.test(language)) throw new Error('Voz no válida.')
    const root = folder && await check(folder)
    const temporary = await fsp.mkdtemp(path.join(os.tmpdir(), 'editator-voz-'))
    try {
      const out = path.join(temporary, 'voz.wav')
      const marks = await speak(parts.map(({ text, gap }) => ({ text, gap })), { voice, speed, language }, out)
      const data = await fsp.readFile(out)
      return root ? { file: await actions.saveFile(null, root, `${cleanName(name)}.wav`, new Uint8Array(data)), marks } : { data: new Uint8Array(data), marks }
    } finally { await fsp.rm(temporary, { recursive: true, force: true }).catch(() => {}) }
  },
  async stopTranscribing() { listening?.control.abort(); listening?.child?.kill() },
  /* Proxies */
  async makeProxy(_, id, file, options) { return video.make(id, await check(file), options) },
  async stopProxy(_, id) { video.stop(id) },
  async dropProxy(_, id) { await video.drop(id) },
  /** Qué hay en este ordenador, para poder explicar por qué algo va lento. */
  async machine() {
    const gpu = await app.getGPUInfo('basic').catch(() => null)
    return { cores: os.cpus().length, cpu: os.cpus()[0]?.model, memory: Math.round(os.totalmem() / 1e9), encoder: video.available() ? (await video.pick().catch(() => []))[0] ?? null : null, gpus: gpu?.gpuDevice?.map((g) => ({ vendor: g.vendorId, active: g.active })) ?? [], fast: settings().gpu !== 'auto', version: app.getVersion() }
  },
  async setGpu(_, value) {
    fs.writeFileSync(settingsFile(), JSON.stringify({ ...settings(), gpu: value === 'auto' ? 'auto' : 'fast' }))
    app.relaunch()
    app.exit(0)
  },
  /* Chat */
  async chatState() { return chat.state() },
  async chatUsage() { return chat.usage() },
  async chatInstall() { chat.install() },
  async chatSignIn() { chat.signIn() },
  async chatSend(_, message) { chat.send(message) },
  async chatStop() { chat.stop() },
  /** Carpeta de Google Drive de este ordenador, o null. */
  async driveFolder() { return drive() },
  /** Guarda un archivo creado en el editor (una grabación) en la carpeta del proyecto, sin pisar nada. */
  async saveFile(_, folder, name, data) {
    const root = folder ? await check(folder) : path.join(app.getPath('music'), 'Editator')
    await fsp.mkdir(root, { recursive: true })
    const { name: base, ext } = path.parse(cleanName(name))
    if (!kindOf(name) || !(data instanceof Uint8Array)) throw new Error('Archivo no válido.')
    let file = path.join(root, `${base}${ext}`)
    for (let i = 2; fs.existsSync(file); i++) file = path.join(root, `${base} ${i}${ext}`)
    await fsp.writeFile(file, data)
    allow(file)
    return { path: file, name: path.basename(file), size: data.byteLength, kind: kindOf(name) }
  },
  /** Documentos de la carpeta del proyecto: el guion. */
  async docs(_, folder) {
    const found = []
    const walk = async (at, depth) => {
      for (const item of await fsp.readdir(at, { withFileTypes: true }).catch(() => [])) {
        if (item.name.startsWith('.') || item.name.startsWith('~$') || found.length >= 100) continue
        const file = path.join(at, item.name)
        if (item.isDirectory()) { if (depth > 0) await walk(file, depth - 1) } else if (PAPERS.includes(path.extname(item.name).toLowerCase())) found.push({ path: file, name: item.name, size: (await fsp.stat(file)).size })
      }
    }
    await walk(await check(folder), 3)
    return found
  },
  /** Lo que hay en una carpeta, sin entrar en las de dentro. Sin `folder`, las carpetas con permiso. */
  async browse(_, folder) {
    if (folder === null) {
      const roots = []
      for (const root of permissions()) if ((await fsp.stat(root).catch(() => null))?.isDirectory()) roots.push(root)
      return { carpetas: roots, nota: 'El usuario puede dar permiso a otras en el chat de Pedrito, con el botón de la carpeta.' }
    }
    const at = await check(folder)
    const items = (await fsp.readdir(at, { withFileTypes: true })).filter((i) => !i.name.startsWith('.') && !i.name.startsWith('~$')).slice(0, 600)
    const files = await Promise.all(items.filter((i) => !i.isDirectory()).map(async (i) => { const stat = await fsp.stat(path.join(at, i.name)).catch(() => null); return { ruta: path.join(at, i.name), tipo: kindOf(i.name) ?? (PAPERS.includes(path.extname(i.name).toLowerCase()) ? 'documento' : 'otro'), mb: stat ? Math.round(stat.size / 1e5) / 10 : null, cambiado: stat ? stat.mtime.toISOString().slice(0, 16) : null } }))
    return { carpeta: at, carpetas: items.filter((i) => i.isDirectory()).map((i) => path.join(at, i.name)), archivos: files }
  },
  /** Abre archivos de una carpeta con permiso. */
  async open(_, files) {
    if (!Array.isArray(files)) throw new Error('Archivos no válidos.')
    const known = await Promise.all(files.slice(0, 100).map((file) => check(file)))
    for (const file of known) if (!kindOf(file)) throw new Error(`${path.basename(file)} no es un vídeo, una foto ni un sonido.`)
    return picked(known)
  },
  /** Da permiso para una carpeta más, para que Pedrito busque en ella. */
  async grant() {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: 'Carpeta en la que puede buscar Pedrito', buttonLabel: 'Dar permiso', defaultPath: drive() ?? app.getPath('videos'), properties: ['openDirectory'] })
    if (canceled) return null
    allow(filePaths[0])
    return filePaths[0]
  },
  /** Copia el proyecto y todos sus archivos a una carpeta nueva, para llevarlo a otro sitio. `files`: rutas. */
  async exportProject(_, name, project, files) {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: 'Dónde guardar el proyecto', buttonLabel: 'Guardar aquí', properties: ['openDirectory', 'createDirectory'] })
    if (canceled) return null
    let root = path.join(filePaths[0], cleanName(name))
    for (let i = 2; fs.existsSync(root); i++) root = path.join(filePaths[0], `${cleanName(name)} ${i}`)
    const media = path.join(root, 'Archivos')
    await fsp.mkdir(media, { recursive: true })
    const list = await Promise.all((Array.isArray(files) ? files : []).map(check))
    let done = 0
    for (const file of list) {
      send('packing', { done, total: list.length, name: path.basename(file) })
      await fsp.copyFile(file, path.join(media, path.basename(file)), fs.constants.COPYFILE_FICLONE)
      done++
    }
    await fsp.writeFile(path.join(root, cleanName(name) + PROJECT), JSON.stringify(project, null, 1))
    allow(root)
    return path.join(root, cleanName(name) + PROJECT)
  },
  /** Abre un archivo de proyecto: { folder, project }. */
  async pickProject() {
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: 'Abrir un proyecto', defaultPath: drive() ?? undefined, filters: [{ name: 'Proyecto de Editeitor', extensions: [PROJECT.slice(1)] }], properties: ['openFile'] })
    if (canceled) return null
    const project = JSON.parse(await fsp.readFile(filePaths[0], 'utf8'))
    if (!project?.id || !project.data) throw new Error('Ese archivo no es un proyecto de Editeitor.')
    const folder = path.dirname(filePaths[0])
    allow(folder)
    return { folder, project }
  },
  async pickFolder(_, start) {
    const defaultPath = start && fs.existsSync(start) ? start : drive() ?? app.getPath('videos')
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: 'Carpeta del proyecto', buttonLabel: 'Usar esta carpeta', defaultPath, properties: ['openDirectory', 'createDirectory'] })
    if (canceled) return null
    allow(filePaths[0])
    return filePaths[0]
  },
  async pickFiles(_, kind, start) {
    const [label, list] = { audio: ['Audio', AUDIO], video: ['Vídeo e imágenes', [...VIDEO, ...IMAGE]], lut: ['LUT', LUT] }[kind] ?? ['Archivos', [...VIDEO, ...IMAGE, ...AUDIO, ...LUT]]
    const extensions = list.map((e) => e.slice(1))
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: 'Añadir', defaultPath: start && fs.existsSync(start) ? start : undefined, filters: [{ name: label, extensions }], properties: ['openFile', 'multiSelections'] })
    return canceled ? [] : picked(filePaths)
  },
  /** Archivos y carpetas arrastrados desde Windows. */
  async dropped(_, paths) {
    const found = await Promise.all((Array.isArray(paths) ? paths : []).filter((p) => typeof p === 'string' && path.isAbsolute(p)).slice(0, 500).map(async (file) => {
      if (!(await fsp.stat(file)).isDirectory()) return kindOf(file) ? picked([file]) : []
      allow(file)
      return list(file)
    }))
    return found.flat()
  },
  async list(_, folder) { return list(await check(folder)) },
  async stat(_, file) {
    const stat = await fsp.stat(await check(file)).catch(() => null)
    return stat && { size: stat.size, modified: stat.mtimeMs }
  },
  /** Una foto que la ventana no sabe leer (las .heic del iPhone), en JPEG. Se convierte una vez. */
  async photo(_, file) { return fsp.readFile(await photoFile(await check(file))) },
  async read(_, file, start, end) {
    if (!(Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end > start && end - start <= MAX_READ)) throw new Error('Trozo no válido.')
    const handle = await handleOf(await check(file))
    const data = Buffer.allocUnsafeSlow(end - start)
    let done = 0
    while (done < data.length) {
      const { bytesRead } = await handle.read(data, done, data.length - done, start + done)
      if (!bytesRead) break
      done += bytesRead
    }
    return done === data.length ? data : data.subarray(0, done)
  },
  /** Guarda el proyecto en su carpeta. Si ha cambiado de nombre, quita el archivo anterior del mismo proyecto. */
  async saveProject(_, folder, name, project) {
    const root = await check(folder)
    const file = path.join(root, cleanName(name) + PROJECT)
    const temporary = `${file}.tmp`
    await fsp.writeFile(temporary, JSON.stringify(project, null, 1))
    await fsp.rename(temporary, file)
    for (const other of await fsp.readdir(root)) {
      const full = path.join(root, other)
      if (!other.endsWith(PROJECT) || full.toLowerCase() === file.toLowerCase()) continue
      const id = await fsp.readFile(full, 'utf8').then((t) => JSON.parse(t).id).catch(() => null)
      if (id === project.id) await fsp.rm(full).catch(() => {})
    }
    return file
  },
  /** El archivo de proyecto que hay en la carpeta, si lo hay. */
  async findProject(_, folder, id) {
    const root = await check(folder)
    for (const name of await fsp.readdir(root).catch(() => [])) {
      if (!name.endsWith(PROJECT)) continue
      const project = await fsp.readFile(path.join(root, name), 'utf8').then(JSON.parse).catch(() => null)
      if (project?.id && (!id || project.id === id)) return project
    }
    return null
  },
  /** `options`: { format: 'mp4' | 'mov', direct: sin preguntar dónde }. */
  async startExport(_, name, folder, { format = 'mp4', direct = false } = {}) {
    const ext = format === 'mov' ? 'mov' : 'mp4'
    const base = folder ? await check(folder) : app.getPath('videos')
    if (direct && folder) {
      // No se pisa ningún vídeo: si ya existe, se numera.
      let filePath = path.join(base, `${cleanName(name)}.${ext}`)
      for (let i = 2; fs.existsSync(filePath) || fs.existsSync(`${filePath}.exportando`); i++) filePath = path.join(base, `${cleanName(name)} (${i}).${ext}`)
      const id = ++counter
      exportsOpen.set(id, { file: filePath, temporary: `${filePath}.exportando`, handle: await fsp.open(`${filePath}.exportando`, 'w') })
      return id
    }
    const { canceled, filePath } = await dialog.showSaveDialog(window, { title: 'Exportar', defaultPath: path.join(base, `${cleanName(name)}.${ext}`), filters: [{ name: 'Vídeo', extensions: [ext] }] })
    if (canceled) return null
    const id = ++counter
    const temporary = `${filePath}.exportando`
    exportsOpen.set(id, { file: filePath, temporary, handle: await fsp.open(temporary, 'w') })
    return id
  },
  async writeExport(_, id, position, data) {
    const { handle } = exportsOpen.get(id)
    await handle.write(data, 0, data.byteLength, position)
  },
  async endExport(_, id, keep) {
    const item = exportsOpen.get(id)
    if (!item) return null
    exportsOpen.delete(id)
    await item.handle.close()
    if (!keep) { await fsp.rm(item.temporary, { force: true }); return null }
    await fsp.rename(item.temporary, item.file)
    allow(item.file)
    return item.file
  },
  async show(_, file) { shell.showItemInFolder(await check(file)) },
  async pending() { const file = waiting; waiting = null; return file },
}

for (const [name, action] of Object.entries(actions)) {
  ipcMain.handle(`editator:${name}`, (event, ...args) => {
    // Solo el editor puede usar esto, y nunca una página incrustada.
    if (event.senderFrame !== window?.webContents.mainFrame || new URL(event.senderFrame.url).origin !== ORIGIN) throw new Error('No permitido.')
    return action(event, ...args)
  })
}

/* ── Abrir un proyecto con doble clic ── */
let waiting = null
function openFile(argv) {
  const file = argv.slice(1).find((a) => a.toLowerCase().endsWith(PROJECT) && fs.existsSync(a))
  if (!file) return
  try {
    const project = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!project.id) return
    const folder = path.dirname(path.resolve(file))
    allow(folder)
    waiting = { folder, project }
    window?.webContents.send('editator:open')
  } catch {
    dialog.showErrorBox('Editeitor', 'Este proyecto no se puede abrir.')
  }
}
app.on('second-instance', (_, argv) => {
  openFile(argv)
  if (window) { if (window.isMinimized()) window.restore(); window.focus() }
})

const OFFLINE = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><meta charset="utf-8"><title>Editeitor</title><body style="margin:0;height:100vh;display:grid;place-content:center;justify-items:center;gap:20px;background:#000;color:#f5f5f7;font:17px system-ui">Sin conexión<a href="${HOME}/video" style="background:#0071e3;color:#fff;padding:10px 22px;border-radius:99px;text-decoration:none">Reintentar</a>`)}`

function createWindow() {
  window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 960, minHeight: 600, show: false, backgroundColor: '#000000', title: 'Editeitor',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false },
  })
  window.once('ready-to-show', () => { window.maximize(); window.show() })
  window.on('closed', () => { window = null })
  window.on('page-title-updated', (event) => event.preventDefault())
  const { webContents } = window
  webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' } })
  webContents.on('will-navigate', (event, url) => { if (new URL(url).origin !== ORIGIN) event.preventDefault() })
  webContents.on('did-fail-load', (_, code, __, ___, main) => { if (main && code !== -3) window.loadURL(OFFLINE) })
  // Si la ventana se cae, se vuelve a abrir donde estaba: los cambios se guardan al momento.
  let falls = 0
  webContents.on('render-process-gone', (_, { reason }) => {
    console.error('Ventana:', reason)
    if (reason === 'clean-exit' || !window || ++falls > 3) return
    setTimeout(() => window?.webContents.reload(), 500)
    setTimeout(() => { falls = 0 }, 60000)
  })
  webContents.on('will-prevent-unload', (event) => {
    const answer = dialog.showMessageBoxSync(window, { type: 'warning', message: 'Se está exportando un vídeo.', buttons: ['Seguir exportando', 'Salir'], defaultId: 0, cancelId: 0 })
    if (answer === 1) event.preventDefault()
  })
  // Botón derecho sobre un texto: cortar, copiar y pegar, como en cualquier programa.
  webContents.on('context-menu', (_, { isEditable, selectionText, editFlags }) => {
    if (!isEditable && !selectionText.trim()) return
    Menu.buildFromTemplate([
      ...(isEditable ? [{ role: 'cut', label: 'Cortar', enabled: editFlags.canCut }] : []),
      { role: 'copy', label: 'Copiar', enabled: editFlags.canCopy },
      ...(isEditable ? [{ role: 'paste', label: 'Pegar', enabled: editFlags.canPaste }] : []),
      { type: 'separator' }, { role: 'selectAll', label: 'Seleccionar todo' },
    ]).popup({ window })
  })
  webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    if (input.key === 'F5') webContents.reload()
    if (input.key === 'F12') webContents.toggleDevTools()
    if (input.key === 'F11') window.setFullScreen(!window.isFullScreen())
  })
  webContents.session.setPermissionRequestHandler((_, permission, done, details) => done(['screen-wake-lock', 'fullscreen', 'local-fonts', 'clipboard-sanitized-write', 'notifications'].includes(permission) || (permission === 'media' && new URL(details.requestingUrl).origin === ORIGIN && details.mediaTypes?.every((t) => t === 'audio')))) // el micrófono, para la voz en off; nunca la cámara
  window.loadURL(`${HOME}/video`)
}

/** Versiones nuevas: se descargan de GitHub por detrás y se instalan al cerrar el programa. */
function update() {
  if (!app.isPackaged) return
  const { autoUpdater } = require('electron-updater')
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('error', (error) => console.error('Actualizar:', error.message))
  const check = () => autoUpdater.checkForUpdates().catch(() => {}) // sin conexión: ya se mirará
  check()
  setInterval(check, 4 * 3600 * 1000)
}

app.whenReady().then(() => {
  video.tidy(heard())
  video.tidy(mattes(), 120)
  video.tidy(path.join(app.getPath('userData'), 'fotos'), 60)
  // Proxies a medias de un cierre inesperado.
  for (const name of fs.existsSync(proxies()) ? fs.readdirSync(proxies()) : []) if (name.endsWith('.tmp.mp4')) fs.rmSync(path.join(proxies(), name), { force: true })
  app.setAppUserModelId('es.pedros.editator')
  Menu.setApplicationMenu(null)
  openFile(process.argv)
  createWindow()
  listen()
  update()
})
app.on('window-all-closed', () => app.quit())
app.on('before-quit', () => {
  listening?.child?.kill()
  video.stop()
  chat.stop()
  cutter?.child.kill()
  fs.rmSync(connectionFile(), { force: true })
  for (const { temporary } of exportsOpen.values()) fs.rmSync(temporary, { force: true })
})
