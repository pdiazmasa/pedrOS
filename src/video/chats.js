/**
 * Conversaciones con Pedrito, una por proyecto. Se guardan en este ordenador.
 * Viven fuera de la pantalla: lo que llega es siempre del proyecto que lo pidió, aunque ya se haya abierto otro.
 */
import { useSyncExternalStore } from 'react'
import { disk } from './disk'
import { chatOf, keepChat } from './library'

const EMPTY = { lesson: null, messages: [], session: null, guided: null, waiting: null, busy: false, loaded: false }
const all = new Map() // proyecto → { messages, session, guided (conversación que ya tiene la guía), waiting (trabajo que se esperaba), busy, loaded }
const listeners = new Set()
const enders = new Set() // avisos de que ha acabado de contestar
let owner = null // proyecto al que está contestando
let idle = Promise.resolve()
let free = () => {}

export const chatNow = (id) => all.get(id) ?? EMPTY
export const useStoredChat = (id) => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => chatNow(id))
export function setChat(id, values) {
  const now = chatNow(id)
  all.set(id, { ...now, ...(typeof values === 'function' ? values(now) : values) })
  for (const l of listeners) l()
}
export const say = (id, ...messages) => setChat(id, (c) => ({ messages: [...c.messages, ...messages] }))
export function saveChat(id) {
  const { session, guided, waiting, messages, loaded } = chatNow(id)
  return loaded ? keepChat(id, { session, guided, waiting, messages: messages.slice(-200) }).catch((e) => console.warn('Chat:', e)) : Promise.resolve()
}
const opening = new Map()
export function openChat(id) {
  if (!opening.has(id)) opening.set(id, chatOf(id).then((old) => setChat(id, { ...(old && { session: old.session ?? null, guided: old.guided ?? null, waiting: old.waiting ?? null, messages: old.messages ?? [] }), loaded: true })))
  return opening.get(id)
}
export const onChatEnd = (listener) => { enders.add(listener); return () => enders.delete(listener) }

let listening = false
function listen() {
  if (listening) return
  listening = true
  disk.onChat((event) => {
    const id = owner
    if (!id) return
    const change = (list) => setChat(id, (c) => ({ messages: list(c.messages) }))
    if (event.type === 'session') setChat(id, { session: event.id })
    else if (event.type === 'start') change((list) => [...list, { role: 'claude', text: '' }])
    else if (event.type === 'text') change((list) => (list.at(-1)?.role === 'claude' ? [...list.slice(0, -1), { ...list.at(-1), text: list.at(-1).text + event.text }] : event.text ? [...list, { role: 'claude', text: event.text }] : list))
    else if (event.type === 'tool') change((list) => [...list, { role: 'tool', id: event.id, name: event.name, summary: event.summary, agent: Boolean(event.agent) }])
    else if (event.type === 'result') change((list) => list.map((m) => (m.id === event.id ? { ...m, done: true, failed: event.failed } : m)))
    else if (event.type === 'result-text' && event.failed) change((list) => [...list, { role: 'error', text: event.text || 'Pedrito no ha podido contestar.' }])
    else if (event.type === 'end') {
      owner = null
      free()
      setChat(id, (c) => ({ busy: false, messages: [...c.messages.filter((m) => m.role !== 'claude' || m.text).map((m) => (m.role === 'tool' && !m.done ? { ...m, done: true, failed: true } : m)), ...(event.error ? [{ role: 'error', text: event.error }] : [])] }))
      saveChat(id)
      for (const l of enders) l(id, event.error)
    }
  })
}

/** Le manda un mensaje. `shown`: cómo se ve en el chat. */
export async function ask(id, text, shown, { prompt, model }) {
  listen()
  say(id, shown)
  setChat(id, { busy: true })
  await idle // si estaba con otro proyecto, que termine de cerrarse
  idle = new Promise((resolve) => { free = resolve })
  owner = id
  try {
    await disk.chatSend({ text, session: chatNow(id).session, prompt, model })
  } catch (e) {
    owner = null
    free()
    say(id, { role: 'error', text: e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '') })
    setChat(id, { busy: false })
  }
  saveChat(id)
}
/** Lo para, si está contestando a este proyecto. */
export const stopChat = (id) => (owner === id ? disk.chatStop() : undefined)
