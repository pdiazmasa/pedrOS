// Aviso diario de las 23:00.
//   { action: "key" }   Un usuario con sesión pide la clave pública para suscribirse.
//   { action: "send" }  El cron de la base de datos manda el aviso (cabecera x-cron-secret).
// Las claves VAPID se generan solas la primera vez y se guardan en push_config,
// una tabla sin políticas RLS: solo la lee esta función.
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const url = Deno.env.get('SUPABASE_URL')!
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

async function getConfig() {
  const { data, error } = await admin.from('push_config').select('*').eq('id', 1).single()
  if (error) throw error
  if (data.vapid_public) return data

  const keys = webpush.generateVAPIDKeys()
  await admin.from('push_config')
    .update({ vapid_public: keys.publicKey, vapid_private: keys.privateKey })
    .eq('id', 1).is('vapid_public', null)
  // Se vuelve a leer: si dos llamadas coinciden, vale la primera que escribió.
  const again = await admin.from('push_config').select('*').eq('id', 1).single()
  if (again.error) throw again.error
  return again.data
}

async function sendAll(config: Record<string, string>) {
  webpush.setVapidDetails('https://github.com/pdiazmasa/pedrOS', config.vapid_public, config.vapid_private)
  const { data: subscriptions, error } = await admin.from('push_subscriptions').select('*')
  if (error) throw error

  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
  const payload = JSON.stringify({ title: '¿Has ido al gimnasio?', body: 'Apúntalo junto con tu peso.', tag: 'daily', url: `/?registro=${today}` })

  let sent = 0
  await Promise.all(subscriptions.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 7200, urgency: 'high' })
      sent++
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode
      console.error('push', status, (e as Error).message)
      // El dispositivo ya no existe o desactivó el aviso.
      if (status === 404 || status === 410) await admin.from('push_subscriptions').delete().eq('id', s.id)
    }
  }))
  return { sent, total: subscriptions.length }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { action } = await req.json().catch(() => ({}))

    if (action === 'key') {
      const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
      const { data, error } = await admin.auth.getUser(token)
      if (error || !data.user) return json({ error: 'No autorizado' }, 401)
      return json({ publicKey: (await getConfig()).vapid_public })
    }
    if (action === 'send') {
      const config = await getConfig()
      if (req.headers.get('x-cron-secret') !== config.cron_secret) return json({ error: 'No autorizado' }, 401)
      return json(await sendAll(config))
    }
    return json({ error: 'Acción desconocida' }, 400)
  } catch (e) {
    console.error('daily-reminder', e)
    return json({ error: 'Error interno' }, 500)
  }
})
