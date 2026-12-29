import { useEffect, useRef, useState } from 'react'
import { ArrowUp, BookOpen, Check, FolderPlus, LoaderCircle, Plus, Sparkles, Square, X } from 'lucide-react'
import JobBar from './JobBar'
import { Icon, PRIMARY, SECONDARY } from './kit'

const TOOLS = { ver_montaje: 'Mirando el montaje', ver_fotogramas: 'Mirando la imagen', editar: 'Editando', crear_subtitulos: 'Creando subtítulos', abrir_proyecto: 'Abriendo un proyecto', Agent: 'Repartiendo el trabajo' }
const IDEAS = [
  ['Montar desde un guion', 'Monta el vídeo entero con el guion y los archivos de la carpeta. Que se parezca a este vídeo mío: '],
  ['Replicar un vídeo', 'Replica este vídeo con mis tomas, y copia también sus textos, zooms y efectos. El vídeo es: '],
  ['Casar cada vídeo con su audio', 'Los audios están grabados aparte. Casa cada vídeo con el suyo, quita el sonido de la cámara y pon cada pareja en un subproyecto, por orden de grabación.'],
  ['Quitar pausas y muletillas', 'Quita las pausas de más de medio segundo, las muletillas y lo que esté repetido. No toques el principio ni el final.'],
  ['Montar al ritmo de una música', 'Monta mis tomas de recurso al ritmo de una música. Busca una que pegue.'],
  ['Animar la franja', 'Crea una animación para la franja que he marcado: '],
  ['Subtítulos', 'Pon subtítulos cortos y corrige lo que se haya oído mal.'],
]

/** Negritas, listas y saltos: lo justo para leer bien las respuestas. */
function Text({ children }) {
  return children.split('\n').map((line, i) => {
    const item = /^\s*[-*•]\s+/.test(line)
    const parts = line.replace(/^\s*[-*•]\s+/, '').replace(/^#+\s*/, '').split(/(\*\*[^*]+\*\*)/).map((part, n) => (part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <strong key={n}>{part.slice(2, -2)}</strong> : part))
    return <span key={i} className={`block min-h-[0.6em] ${item ? 'relative pl-3 before:absolute before:left-0.5 before:content-["•"]' : ''}`}>{parts}</span>
  })
}

const ORDER = 'irm https://claude.ai/install.ps1 | iex'
function Setup({ state, onInstall, onSignIn, onCheck }) {
  const [copied, setCopied] = useState(false)
  // Al acabar en la otra ventana, esto avanza solo.
  useEffect(() => {
    const timer = setTimeout(onCheck, 4000)
    return () => clearTimeout(timer)
  }, [state, onCheck])
  return (
    <div className="space-y-3 p-3 text-sm">
      <p>Pedrito funciona con <strong>Claude Code</strong>, con tu propia cuenta de Claude. Gasta del límite de tu plan, igual que la app.</p>
      <ol className="space-y-2">
        <li className="flex items-center gap-2">{state.installed ? <Check className="h-4 w-4 text-[#7ee2a8]" /> : <span className="w-4 text-center">1</span>}<span className="flex-1">Instalar Claude Code</span>{!state.installed && <button type="button" onClick={onInstall} className={PRIMARY}>Instalar</button>}</li>
        <li className="flex items-center gap-2"><span className="w-4 text-center">2</span><span className="flex-1">Entrar con tu cuenta</span>{state.installed && <button type="button" onClick={onSignIn} className={PRIMARY}>Entrar</button>}</li>
      </ol>
      <p className="text-xs text-muted-foreground">Se abre una ventana de Windows con el instalador oficial de Anthropic. Editeitor no ve tu contraseña.</p>
      {!state.installed && (
        <div className="space-y-2 border-t border-border pt-3 text-xs text-muted-foreground">
          <p>La app de Claude lleva Claude Code dentro, pero solo para ella. Editeitor necesita el programa suelto.</p>
          <p>Si no se abre ninguna ventana, abre PowerShell desde el menú Inicio, pega esto y pulsa Intro:</p>
          <button type="button" title="Copiar" onClick={() => navigator.clipboard.writeText(ORDER).then(() => setCopied(true), () => {})} className="w-full select-text rounded bg-background px-2 py-1.5 text-left font-mono text-foreground">{ORDER}</button>
          {copied && <p role="status">Copiado</p>}
        </div>
      )}
    </div>
  )
}

/** Lo que queda del plan. Claude no da el número de tokens, solo qué parte del límite se ha gastado. */
function Usage({ usage, onRefresh }) {
  useEffect(() => {
    onRefresh()
    const timer = setInterval(onRefresh, 5 * 60000)
    return () => clearInterval(timer)
  }, [onRefresh])
  const parts = [['session', 'Sesión', { hour: '2-digit', minute: '2-digit' }], ['week', 'Semana', { weekday: 'long', hour: '2-digit', minute: '2-digit' }]].filter(([key]) => usage?.[key])
  if (!parts.length) return null
  return (
    <div className="flex gap-4 border-t border-border px-3 py-2">
      {parts.map(([key, label, when]) => {
        const { left, resets } = usage[key]
        const low = left <= 10
        return (
          <div key={key} role="meter" aria-label={`Queda de tu plan, ${label.toLowerCase()}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={left} title={resets ? `Se renueva: ${new Date(resets).toLocaleString('es-ES', when)}` : undefined} className="min-w-0 flex-1 text-[11px]">
            <p className="flex justify-between text-muted-foreground"><span>{label}</span><span className={`tabular-nums ${low ? 'text-[#ff9f0a]' : 'text-foreground-secondary'}`}>queda {left} %</span></p>
            <span className="mt-1 block h-1 overflow-hidden rounded-full bg-foreground/[.12]"><span className={`block h-full rounded-full ${low ? 'bg-[#ff9f0a]' : 'bg-link'}`} style={{ width: `${left}%` }} /></span>
          </div>
        )
      })}
    </div>
  )
}

/** Conversación con Pedrito al lado del montaje. `chat`: lo que devuelve useChat. */
export default function ChatPanel({ chat, ask = '', range, chosen, onClose, onStyles }) {
  const [text, setText] = useState(ask)
  const end = useRef(null)
  const input = useRef(null)
  const { messages, busy, state, model } = chat
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [messages])
  function send() {
    if (!text.trim() || busy) return
    chat.send(text.trim())
    setText('')
  }
  const ready = state?.installed && state.signedIn
  return (
    <section aria-label="Pedrito" className="flex min-h-0 flex-col overflow-hidden rounded-md bg-surface max-lg:fixed max-lg:inset-0 max-lg:z-50 lg:w-[340px] lg:shrink-0">
      <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border pl-3 pr-1">
        <Sparkles className="h-3.5 w-3.5 text-[#d97757]" /><span title={`Conversación del proyecto «${chat.name}»`} className="min-w-0 flex-1 truncate text-sm">Pedrito <span className="text-xs text-muted-foreground">{chat.name}</span></span>
        <select aria-label="Modelo" value={model} onChange={(e) => chat.setModel(e.target.value)} className="h-6 rounded border border-border bg-surface px-1 text-[11px]"><option value="">Automático</option><option value="sonnet">Sonnet</option><option value="opus">Opus</option><option value="haiku">Haiku</option></select>
        {chat.grant && <Icon icon={FolderPlus} label="Dejar que Pedrito busque en otra carpeta" title="Dejar que Pedrito busque en otra carpeta: por ejemplo, la de tus vídeos anteriores" onClick={async () => { const path = await chat.grant(); if (path) { setText((t) => `${t}${t ? '\n' : ''}Puedes mirar en la carpeta ${path}`); input.current?.focus() } }} />}
        <Icon icon={BookOpen} label="Así editas" title="Así editas: lo que Pedrito sabe de tu estilo" onClick={onStyles} />
        <Icon icon={Plus} label="Conversación nueva" disabled={busy} onClick={chat.clear} />
        <Icon icon={X} label="Cerrar el chat" onClick={onClose} />
      </div>
      {!state ? <p className="p-3 text-sm text-muted-foreground">Buscando a Pedrito…</p> : !ready ? <Setup state={state} onInstall={chat.install} onSignIn={chat.signIn} onCheck={chat.check} /> : (
        <>
          <div className="min-h-0 flex-1 select-text space-y-3 overflow-y-auto p-3 text-[13px] leading-snug">
            {!messages.length && (
              <div className="space-y-1.5">
                <p className="pb-1 text-muted-foreground">Soy Pedrito. Dime qué quieres y lo hago en el montaje. Lo ves al momento y se puede deshacer.</p>
                {IDEAS.map(([label, start]) => <button key={label} type="button" onClick={() => { setText(start); input.current.focus() }} className="block w-full rounded-md border border-border px-3 py-2 text-left hover:bg-surface-elevated">{label}</button>)}
              </div>
            )}
            {messages.map((m, i) => (
              m.role === 'user' ? <div key={i} className="ml-6 whitespace-pre-wrap rounded-lg bg-surface-elevated px-3 py-2">{m.text}</div>
                : m.role === 'job' ? <div key={i} className={`flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs ${m.failed ? 'bg-[#ff9f0a]/15 text-[#ffc56b]' : 'bg-[#30d158]/15 text-[#7ee2a8]'}`}>{m.failed ? <X className="h-3.5 w-3.5 shrink-0" /> : <Check className="h-3.5 w-3.5 shrink-0" />}{m.text}</div>
                : m.role === 'tool' ? <div key={i} className="flex items-center gap-2 text-xs text-muted-foreground">{m.done ? m.failed ? <X className="h-3.5 w-3.5 shrink-0 text-red-400" /> : <Check className="h-3.5 w-3.5 shrink-0 text-[#7ee2a8]" /> : <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin" />}<span className="min-w-0 truncate">{m.agent ? '↳ ' : ''}{m.summary || TOOLS[m.name] || m.name}</span></div>
                  : m.role === 'cost' ? <p key={i} className="text-xs text-muted-foreground">{m.text}</p>
                  : m.role === 'error' ? <div key={i} role="alert" className="rounded-md bg-red-500/15 px-3 py-2 text-red-300">{m.text}</div>
                    : <div key={i}><Text>{m.text}</Text></div>
            ))}
            {busy && <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status"><LoaderCircle className="h-3.5 w-3.5 animate-spin" />Trabajando…</p>}
            {chat.cut && <div className="flex items-center justify-between gap-2 rounded-md bg-surface-elevated px-3 py-2 text-xs"><span>Editeitor se cerró antes de terminar: {chat.cut}.</span><button type="button" onClick={chat.resume} className={SECONDARY}>Seguir</button></div>}
            <span ref={end} />
          </div>
          <JobBar jobs={chat.jobs} className="shrink-0 border-t border-border px-3 py-2" />
          <div className="shrink-0 border-t border-border p-2">
            {(range || chosen > 0) && <p className="flex gap-1.5 pb-1.5 text-[11px] text-muted-foreground">{range && <span className="rounded bg-[#ffd60a]/20 px-1.5 py-0.5 text-[#ffd60a]">Franja marcada</span>}{chosen > 0 && <span className="rounded bg-surface-elevated px-1.5 py-0.5">{chosen === 1 ? '1 elegido' : `${chosen} elegidos`}</span>}</p>}
            <div className="flex items-end gap-1.5 rounded-lg border border-border bg-background p-1.5 focus-within:border-link">
              <textarea ref={input} aria-label="Mensaje para Pedrito" rows={Math.min(8, Math.max(2, text.split('\n').length))} value={text} placeholder="Pídele algo a Pedrito…" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} className="min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1 text-[13px] outline-none" />
              {busy ? <Icon icon={Square} label="Parar" onClick={chat.stop} /> : <button type="button" aria-label="Enviar" disabled={!text.trim()} onClick={send} className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground disabled:opacity-35"><ArrowUp className="h-4 w-4" /></button>}
            </div>
          </div>
          <Usage usage={chat.usage} onRefresh={chat.measure} />
        </>
      )}
    </section>
  )
}
