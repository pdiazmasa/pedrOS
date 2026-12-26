/** Tableros, columnas y tarjetas. Lo borrado se marca (is_trashed), no se elimina. */
import { supabase } from '../supabaseClient'
import { fetchAll, unwrap, userId } from './db'

const FIELDS = {
  boards: 'id, title, position',
  columns: 'id, board_id, name, position',
  cards: 'id, board_id, column_id, title, description, position',
}
const START = ['Por hacer', 'Haciendo', 'Hecho']

export async function loadTrellos() {
  const load = (kind) => fetchAll(() =>
    supabase.from(`trellos_${kind}`).select(FIELDS[kind]).eq('is_trashed', false).order('position').order('created_at').order('id'))
  const [boards, columns, cards] = await Promise.all([load('boards'), load('columns'), load('cards')])
  return { boards, columns, cards }
}

/** `kind`: boards, columns o cards. */
export async function create(kind, values) {
  return unwrap(supabase.from(`trellos_${kind}`).insert({ user_id: await userId(), ...values }).select(FIELDS[kind]).single())
}
export const update = (kind, id, values) => unwrap(supabase.from(`trellos_${kind}`).update(values).eq('id', id).select(FIELDS[kind]).single())
export const trash = (kind, id) => unwrap(supabase.from(`trellos_${kind}`).update({ is_trashed: true }).eq('id', id))

/** Un tablero nuevo ya trae sus tres columnas. */
export async function createBoard(title, position) {
  const board = await create('boards', { title, position })
  const user_id = await userId()
  const columns = await unwrap(supabase.from('trellos_columns').insert(START.map((name, i) => ({ user_id, board_id: board.id, name, position: i }))).select(FIELDS.columns))
  return { board, columns }
}

/** La posición que va después de todas. */
export const nextPosition = (list) => Math.max(-1, ...list.map((item) => item.position)) + 1
