/** Conexiones automáticas de Finanzas (función finance-sync). */
import { supabase } from '../supabaseClient'

async function call(body, headers) {
  const { data, error } = await supabase.functions.invoke('finance-sync', { body, headers })
  if (!error) return data
  const details = await error.context?.json?.().catch(() => null)
  throw Object.assign(new Error(details?.error ?? 'No se ha podido conectar. Inténtalo de nuevo.'), { code: details?.code })
}

export const syncInvestments = () => call({ action: 'sync' })
export const importTradeRepublic = async (file) => call(await file.text(), { 'Content-Type': 'text/csv' })
