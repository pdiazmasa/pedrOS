/**
 * Editator para Windows: una ventana que carga el editor de pedrOS y le da acceso a las carpetas que elijas.
 * El editor se actualiza con la web; esto solo cambia si hace falta algo nuevo del ordenador.
 */
const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron')
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const path = require('node:path')

const HOME = (!app.isPackaged && process.env.EDITATOR_URL) || 'https://pedroserp.vercel.app'
const ORIGIN = new URL(HOME).origin
const PROJECT = '.editator'
const VIDEO = ['.mp4', '.mov', '.mkv', '.webm', '.m4v']
const AUDIO = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac']
const MAX_READ = 64 * 1024 * 1024

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
if (!app.requestSingleInstanceLock()) app.quit()

let window = null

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
  const inside = (file) => [...permissions()].some((root) => {
    const relative = path.relative(root, file)
    return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
  })
  const plain = path.resolve(target)
  if (!inside(plain)) throw new Error('Editator no tiene permiso para esa carpeta.')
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

async function list(folder, depth = 4) {
  const found = []
  for (const item of await fsp.readdir(folder, { withFileTypes: true }).catch(() => [])) {
    if (item.name.startsWith('.')) continue
    const full = path.join(folder, item.name)
    if (item.isDirectory()) { if (depth > 0) found.push(...await list(full, depth - 1)) } else {
      const ext = path.extname(item.name).toLowerCase()
      const kind = VIDEO.includes(ext) ? 'video' : AUDIO.includes(ext) ? 'audio' : null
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

const actions = {
  async pickFolder(_, start) {
    const defaultPath = start && fs.existsSync(start) ? start : drive() ?? app.getPath('videos')
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: 'Carpeta del proyecto', buttonLabel: 'Usar esta carpeta', defaultPath, properties: ['openDirectory', 'createDirectory'] })
    if (canceled) return null
    allow(filePaths[0])
    return filePaths[0]
  },
  async pickFiles(_, kind, start) {
    const extensions = (kind === 'audio' ? AUDIO : kind === 'video' ? VIDEO : [...VIDEO, ...AUDIO]).map((e) => e.slice(1))
    const { canceled, filePaths } = await dialog.showOpenDialog(window, { title: 'Añadir', defaultPath: start && fs.existsSync(start) ? start : undefined, filters: [{ name: kind === 'audio' ? 'Audio' : 'Vídeo y audio', extensions }], properties: ['openFile', 'multiSelections'] })
    if (canceled) return []
    return Promise.all(filePaths.map(async (file) => {
      allow(file)
      const stat = await fsp.stat(file)
      return { path: file, name: path.basename(file), size: stat.size, modified: stat.mtimeMs, kind: AUDIO.includes(path.extname(file).toLowerCase()) ? 'audio' : 'video' }
    }))
  },
  async list(_, folder) { return list(await check(folder)) },
  async stat(_, file) {
    const stat = await fsp.stat(await check(file)).catch(() => null)
    return stat && { size: stat.size, modified: stat.mtimeMs }
  },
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
  async startExport(_, name, folder) {
    const base = folder ? await check(folder) : app.getPath('videos')
    const { canceled, filePath } = await dialog.showSaveDialog(window, { title: 'Exportar', defaultPath: path.join(base, `${cleanName(name)}.mp4`), filters: [{ name: 'Vídeo', extensions: ['mp4'] }] })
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
    dialog.showErrorBox('Editator', 'Este proyecto no se puede abrir.')
  }
}
app.on('second-instance', (_, argv) => {
  openFile(argv)
  if (window) { if (window.isMinimized()) window.restore(); window.focus() }
})

const OFFLINE = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><meta charset="utf-8"><title>Editator</title><body style="margin:0;height:100vh;display:grid;place-content:center;justify-items:center;gap:20px;background:#000;color:#f5f5f7;font:17px system-ui">Sin conexión<a href="${HOME}/video" style="background:#0071e3;color:#fff;padding:10px 22px;border-radius:99px;text-decoration:none">Reintentar</a>`)}`

function createWindow() {
  window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 960, minHeight: 600, show: false, backgroundColor: '#000000', title: 'Editator',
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
  webContents.on('will-prevent-unload', (event) => {
    const answer = dialog.showMessageBoxSync(window, { type: 'warning', message: 'Se está exportando un vídeo.', buttons: ['Seguir exportando', 'Salir'], defaultId: 0, cancelId: 0 })
    if (answer === 1) event.preventDefault()
  })
  webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    if (input.key === 'F5') webContents.reload()
    if (input.key === 'F12') webContents.toggleDevTools()
    if (input.key === 'F11') window.setFullScreen(!window.isFullScreen())
  })
  webContents.session.setPermissionRequestHandler((_, permission, done) => done(permission === 'screen-wake-lock'))
  window.loadURL(`${HOME}/video`)
}

app.whenReady().then(() => {
  app.setAppUserModelId('es.pedros.editator')
  Menu.setApplicationMenu(null)
  openFile(process.argv)
  createWindow()
})
app.on('window-all-closed', () => app.quit())
app.on('before-quit', () => { for (const { temporary } of exportsOpen.values()) fs.rmSync(temporary, { force: true }) })
