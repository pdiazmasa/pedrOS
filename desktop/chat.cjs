/**
 * Chat con Claude dentro de Editeitor. Lanza el Claude Code que tengas instalado, con tu propia cuenta,
 * y solo le da las herramientas de este editor: no puede tocar otros archivos ni ejecutar nada en el ordenador.
 */
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const windows = process.platform === 'win32'

function find() {
  if (process.env.EDITATOR_CLAUDE) return process.env.EDITATOR_CLAUDE
  const home = process.env.USERPROFILE || process.env.HOME || ''
  const name = windows ? 'claude.exe' : 'claude'
  const places = [
    path.join(home, '.local', 'bin', name),
    ...(windows ? [path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', name), path.join(process.env.APPDATA || '', 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', name)] : []),
    ...(process.env.PATH || '').split(path.delimiter).filter(Boolean).map((folder) => path.join(folder, name)),
  ]
  return places.find((file) => { try { return fs.statSync(file).isFile() } catch { return false } }) ?? null
}

/** Una ventana de PowerShell a la vista, para que se vea lo que pasa. */
function terminal(command) {
  // El título va entre comillas: si no, `start` lo toma por el programa y abre la app de Claude. La orden va codificada para que cmd no la toque.
  // Si el programa se abrió desde PowerShell 7, sus módulos no valen para este y `irm` no existiría.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== 'psmodulepath'))
  const code = Buffer.from(command, 'utf16le').toString('base64')
  spawn('cmd.exe', ['/d', '/s', '/c', `"start "Claude Code" powershell.exe -NoProfile -ExecutionPolicy Bypass -NoExit -EncodedCommand ${code}"`], { env, windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' }).unref()
}

module.exports = ({ folder, server, tell }) => {
  let child = null

  return {
    async state() {
      const file = find()
      if (!file) return { installed: false, signedIn: false }
      return new Promise((resolve) => {
        const probe = spawn(file, ['auth', 'status'], { windowsHide: true })
        let text = ''
        const end = () => { let signedIn = false; try { signedIn = Boolean(JSON.parse(text).loggedIn) } catch { /* sin respuesta */ } resolve({ installed: true, signedIn }) }
        probe.stdout.on('data', (chunk) => { text += chunk })
        probe.on('error', () => resolve({ installed: false, signedIn: false }))
        probe.on('close', end)
        setTimeout(() => probe.kill(), 15000).unref()
      })
    },
    // El instalador oficial de Anthropic y su inicio de sesión: Editeitor no ve tu cuenta ni tu contraseña.
    install() { if (windows) terminal('irm https://claude.ai/install.ps1 | iex; Write-Host "Listo. Vuelve a Editeitor."') },
    signIn() { const file = find(); if (windows && file) terminal(`& '${file.replaceAll("'", "''")}' auth login`) },

    /** Manda un mensaje. `session`: la conversación que sigue; sin ella, empieza otra. */
    send({ text, session, prompt, model }) {
      if (child) throw new Error('Claude todavía está contestando.')
      const file = find()
      if (!file) throw new Error('Falta Claude Code.')
      fs.mkdirSync(folder, { recursive: true })
      const config = path.join(folder, 'editator.json')
      // El complemento se ejecuta con el propio programa: no hace falta tener Node.
      fs.writeFileSync(config, JSON.stringify({ mcpServers: { editator: { type: 'stdio', ...server } } }))
      const args = [
        '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
        '--mcp-config', config, '--strict-mcp-config', '--tools', 'Agent', '--allowedTools', 'mcp__editator,Agent', '--permission-mode', 'dontAsk', '--setting-sources', '',
        '--disable-slash-commands', '--system-prompt', String(prompt),
        ...(['sonnet', 'opus', 'haiku', 'fable'].includes(model) ? ['--model', model] : []),
        ...(/^[0-9a-f-]{36}$/.test(session ?? '') ? ['--resume', session] : []),
      ]
      const mine = (child = spawn(file, args, { cwd: folder, windowsHide: true, env: { ...process.env, MCP_TOOL_TIMEOUT: '180000' } }))
      let rest = ''
      let log = ''
      let finished = false
      const end = (error) => { if (finished) return; finished = true; if (child === mine) child = null; tell({ type: 'end', error }) }
      mine.stdout.setEncoding('utf8')
      mine.stdout.on('data', (chunk) => {
        rest += chunk
        const lines = rest.split('\n')
        rest = lines.pop()
        for (const line of lines) { if (!line.trim()) continue; try { handle(JSON.parse(line)) } catch { /* no es un mensaje */ } }
      })
      mine.stderr.on('data', (chunk) => { log = (log + chunk).slice(-2000) })
      mine.on('error', (error) => end(error.message))
      mine.on('close', (code) => end(code && !mine.stopped ? log.trim().split('\n').at(-1) || `Claude se ha cerrado (${code}).` : null))
      function handle(message) {
        const agent = message.parent_tool_use_id ?? null
        if (message.type === 'system' && message.subtype === 'init') tell({ type: 'session', id: message.session_id, model: message.model })
        else if (message.type === 'stream_event' && !agent && message.event?.type === 'content_block_delta' && message.event.delta?.type === 'text_delta') tell({ type: 'text', text: message.event.delta.text })
        else if (message.type === 'stream_event' && !agent && message.event?.type === 'content_block_start' && message.event.content_block?.type === 'text') tell({ type: 'start' })
        else if (message.type === 'assistant') {
          for (const block of message.message?.content ?? []) if (block.type === 'tool_use') tell({ type: 'tool', id: block.id, agent, name: String(block.name).replace('mcp__editator__', ''), summary: String(block.input?.resumen ?? block.input?.description ?? '').slice(0, 160) })
          if (message.error) tell({ type: 'text', text: '' })
        } else if (message.type === 'user') {
          for (const block of Array.isArray(message.message?.content) ? message.message.content : []) if (block.type === 'tool_result') tell({ type: 'result', id: block.tool_use_id, failed: Boolean(block.is_error) })
        } else if (message.type === 'result') {
          tell({ type: 'result-text', text: message.is_error ? String(message.result ?? '') : '', failed: Boolean(message.is_error) })
          mine.stdin.end()
        }
      }
      mine.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: String(text) }] } })}\n`)
    },
    stop() { if (child) { child.stopped = true; child.kill() } },
  }
}
