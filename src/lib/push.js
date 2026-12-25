/** Aviso diario de las 23:00 (Web Push). */
import { supabase } from '../supabaseClient'

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

function toBytes(base64url) {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), (c) => c.charCodeAt(0))
}

export async function isReminderOn() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || Notification.permission !== 'granted') return false
  const registration = await navigator.serviceWorker.getRegistration()
  return Boolean(await registration?.pushManager.getSubscription())
}

/** Lanza un Error con un mensaje para mostrar si no se puede activar. */
export async function enableReminder() {
  if (isIOS && !isInstalled()) throw new Error('Abre pedrOS desde su icono en la pantalla de inicio y vuelve a pulsar la campana.')
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('Este navegador no admite notificaciones.')

  // El permiso debe pedirse justo tras el toque, antes de cualquier otra espera.
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Las notificaciones están bloqueadas. Actívalas para pedrOS en los ajustes del móvil.')
  }
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration) throw new Error('Las notificaciones solo funcionan en la web publicada.')

  const { data, error } = await supabase.functions.invoke('daily-reminder', { body: { action: 'key' } })
  if (error || !data?.publicKey) throw new Error('No se ha podido activar el aviso. Inténtalo más tarde.')

  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(data.publicKey) })
  const { endpoint, keys } = subscription.toJSON()
  const { data: { session } } = await supabase.auth.getSession()
  const { error: saveError } = await supabase
    .from('push_subscriptions')
    .upsert({ user_id: session.user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth }, { onConflict: 'endpoint' })
  if (saveError) {
    await subscription.unsubscribe()
    throw new Error('No se ha podido activar el aviso. Inténtalo más tarde.')
  }
  await registration.showNotification('Aviso activado', { body: 'Cada noche a las 23:00.', icon: '/icon-192.png' })
}

export async function disableReminder() {
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  if (!subscription) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint)
  await subscription.unsubscribe()
}
