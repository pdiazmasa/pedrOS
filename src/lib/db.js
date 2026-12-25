import { supabase } from '../supabaseClient'

/** Devuelve los datos de una consulta o lanza su error. */
export async function unwrap(query) {
  const { data, error } = await query
  if (error) throw error
  return data
}

/** Supabase devuelve como mucho 1000 filas por consulta: se pide por páginas. */
export async function fetchAll(build) {
  const rows = []
  for (let from = 0; ; from += 1000) {
    const page = await unwrap(build().range(from, from + 999))
    rows.push(...page)
    if (page.length < 1000) return rows
  }
}

export async function userId() {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Sesión caducada')
  return session.user.id
}
