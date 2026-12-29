const { spawn, execSync } = require('node:child_process'), fs = require('node:fs'), path = require('node:path')
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
function terminal(command, env) {
  const code = Buffer.from(command, 'utf16le').toString('base64')
  spawn('cmd.exe', ['/d', '/s', '/c', `"start "Claude Code" powershell.exe -NoProfile -ExecutionPolicy Bypass -NoExit -EncodedCommand ${code}"`], { windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore', env }).unref()
}
;(async () => {
  const bin = path.join(process.env.USERPROFILE, '.local', 'bin', 'claude.exe')
  for (const [name, clean] of [['tal cual', false], ['sin PSModulePath', true]]) {
    const log = path.join(process.env.TEMP, `log-${clean}.txt`), env = { ...process.env }
    if (clean) for (const k of Object.keys(env)) if (k.toLowerCase() === 'psmodulepath') delete env[k]
    terminal(`try { irm https://claude.ai/install.ps1 | iex *>&1 | Tee-Object -FilePath '${log}' } catch { [IO.File]::AppendAllText('${log}', "FALLO " + $_) } ; [IO.File]::AppendAllText('${log}', " FIN " + (Test-Path '${bin}'))`, env)
    const t = Date.now()
    while (Date.now() - t < 100000) { await wait(3000); if (fs.existsSync(log) && fs.readFileSync(log).toString().replace(/\0/g, '').includes('FIN')) break }
    console.log('==', name, Math.round((Date.now() - t) / 1000), 's', fs.existsSync(bin), fs.existsSync(log) ? fs.readFileSync(log).toString().replace(/\0/g, '').slice(0, 1500) : 'sin registro')
    if (fs.existsSync(bin)) break
  }
  console.log(execSync('tasklist /fi "imagename eq powershell.exe"').toString())
  process.exit(0)
})()
