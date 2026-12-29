#!/usr/bin/env node
/**
 * Complemento de Editeitor para Claude (MCP por la entrada y salida estándar, sin dependencias).
 * No sabe editar: pasa cada petición al programa, que tiene que estar abierto.
 */
const fs = require('node:fs')
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')

const DATA = process.env.EDITATOR_DATA || path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Editator')
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

const object = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false })
const TOOLS = [
  {
    name: 'ver_montaje',
    description: 'Lee el proyecto abierto en Editeitor: clips, audio, textos, capas, subtítulos con sus tiempos, archivos disponibles y la guía de operaciones para editar. Llámala antes de cambiar nada. Si no hay ningún proyecto abierto, devuelve la lista de proyectos.',
    inputSchema: object({ guia: { type: 'boolean', description: 'true: con la guía completa, aunque ya se haya dado en esta conversación. false: sin ella.' }, archivos: { type: 'boolean', description: 'false: sin la lista de archivos, para ver solo cómo va el montaje.' } }),
    annotations: { title: 'Ver el montaje', readOnlyHint: true },
  },
  {
    name: 'abrir_proyecto',
    description: 'Abre en Editeitor un proyecto de la lista que da ver_montaje.',
    inputSchema: object({ id: { type: 'string' } }, ['id']),
    annotations: { title: 'Abrir un proyecto', readOnlyHint: false, destructiveHint: false },
  },
  {
    name: 'ver_fotogramas',
    description: 'Devuelve una imagen con varios fotogramas y su segundo. Sin `archivo`, del montaje tal como se exportaría; con `archivo` (id de un archivo de ver_montaje), del vídeo original. Sin `tiempos`, los reparte por toda la duración.',
    inputSchema: object({ tiempos: { type: 'array', items: { type: 'number' }, maxItems: 16, description: 'Segundos' }, archivo: { type: 'string' } }),
    annotations: { title: 'Ver fotogramas', readOnlyHint: true },
  },
  {
    name: 'editar',
    description: 'Aplica una lista de operaciones al proyecto abierto, en orden y todas a la vez: si una falla, no se aplica ninguna. El usuario lo ve al momento y puede deshacerlo de un paso. Las operaciones están en la guía de ver_montaje.',
    inputSchema: object({ resumen: { type: 'string', description: 'Qué cambia, en pocas palabras. Lo ve el usuario.' }, agente: { type: 'string', description: 'Si trabajan varios agentes a la vez, el nombre corto del que edita (por ejemplo «Cortes» o «Textos»). El usuario ve su puntero.' }, operaciones: { type: 'array', minItems: 1, maxItems: 300, items: { type: 'object', properties: { op: { type: 'string' } }, required: ['op'] } } }, ['resumen', 'operaciones']),
    annotations: { title: 'Editar el montaje', readOnlyHint: false, destructiveHint: false },
  },
  {
    name: 'crear_subtitulos',
    description: 'Transcribe la voz del montaje en el ordenador y crea los subtítulos. Sustituye a los que haya. Puede tardar más de un minuto; si sigue en marcha, consulta ver_montaje después.',
    inputSchema: object({ idioma: { type: 'string', enum: ['es', 'en'] } }),
    annotations: { title: 'Crear subtítulos', readOnlyHint: false, destructiveHint: true },
  },
]

function call(name, args) {
  return new Promise((resolve, reject) => {
    let connection
    try {
      connection = JSON.parse(fs.readFileSync(path.join(DATA, 'conexion.json'), 'utf8'))
    } catch {
      reject(new Error('Editeitor no está abierto en este ordenador. Pide al usuario que lo abra.'))
      return
    }
    let text = ''
    const socket = net.createConnection(connection.pipe)
    socket.setEncoding('utf8')
    socket.on('connect', () => socket.write(`${JSON.stringify({ token: connection.token, name, args })}\n`))
    socket.on('data', (chunk) => { text += chunk })
    socket.on('error', () => reject(new Error('No se puede hablar con Editeitor. Pide al usuario que lo cierre y lo vuelva a abrir.')))
    socket.on('close', () => {
      try {
        const { result, error } = JSON.parse(text)
        if (error) reject(new Error(error))
        else resolve(result)
      } catch {
        reject(new Error('Editeitor se ha cerrado sin contestar.'))
      }
    })
  })
}

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)

async function handle({ id, method, params }) {
  if (id === undefined) return // avisos
  if (method === 'initialize') {
    const version = VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : VERSIONS[0]
    send({ id, result: { protocolVersion: version, capabilities: { tools: {} }, serverInfo: { name: 'editator', title: 'Editeitor', version: '1.0.0' }, instructions: 'Editeitor es el editor de vídeo del usuario. Empieza por ver_montaje, mira fotogramas si la decisión depende de la imagen y aplica los cambios con editar. Después de editar, comprueba el resultado con ver_fotogramas. Exportar lo hace el usuario.' } })
  } else if (method === 'ping') send({ id, result: {} })
  else if (method === 'tools/list') send({ id, result: { tools: TOOLS } })
  else if (method === 'tools/call') {
    try {
      if (!TOOLS.some((t) => t.name === params?.name)) throw new Error('No existe esa acción.')
      const { image, ...data } = await call(params.name, params.arguments ?? {})
      const content = [{ type: 'text', text: JSON.stringify(data) }]
      if (image) content.unshift({ type: 'image', data: image, mimeType: 'image/jpeg' })
      send({ id, result: { content } })
    } catch (error) {
      send({ id, result: { content: [{ type: 'text', text: error.message }], isError: true } })
    }
  } else send({ id, error: { code: -32601, message: 'Método no disponible' } })
}

let pending = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  pending += chunk
  const lines = pending.split('\n')
  pending = lines.pop()
  for (const line of lines) {
    if (!line.trim()) continue
    try { handle(JSON.parse(line)) } catch { send({ id: null, error: { code: -32700, message: 'Mensaje no válido' } }) }
  }
})
process.stdin.on('end', () => process.exit(0))
