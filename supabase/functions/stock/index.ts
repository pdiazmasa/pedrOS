// Vídeos y fotos de stock para Editeitor (Pexels y Pixabay), sin que las claves salgan del servidor.
//   { query, kind: "video" | "image", shape?: "portrait" | "landscape", page?, lang?: "es" | "en" }   → { items }
//   { url }   Baja un archivo de esos bancos, para cuando el navegador no puede hacerlo directamente.
// Secretos: PEXELS_API_KEY, PIXABAY_API_KEY. Con uno basta; sin ninguno contesta { code: "no-key" }.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const HOSTS = ['videos.pexels.com', 'images.pexels.com', 'cdn.pixabay.com', 'pixabay.com']
const EACH = 24

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>
type Ask = { query: string; kind: 'video' | 'image'; shape: '' | 'portrait' | 'landscape'; page: number; lang: 'es' | 'en' }
type Item = { id: string; source: string; kind: string; title: string; author: string; page: string; duration?: number; width: number; height: number; thumb: string; frames: string[]; files: { url: string; width: number; height: number; fps?: number }[] }

async function get(source: string, url: string, headers: Record<string, string> = {}): Promise<Row> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(12000) })
  if (!response.ok) {
    await response.body?.cancel()
    console.error('stock', source, response.status)
    throw Object.assign(new Error(source), { code: response.status === 429 ? 'limit' : response.status === 401 || response.status === 403 || response.status === 400 ? 'bad-key' : 'down' })
  }
  return await response.json()
}
/** «https://www.pexels.com/video/drone-view-of-a-city-123/» → «drone view of a city». */
const titleOf = (url: string) => decodeURIComponent(url.replace(/\/+$/, '').split('/').pop() ?? '').replace(/-?\d+$/, '').replaceAll('-', ' ')
/** Unos cuantos, repartidos de principio a fin. */
const some = (list: string[], n: number) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]))

async function pexels(key: string, { query, kind, shape, page, lang }: Ask): Promise<Item[]> {
  const params = new URLSearchParams({ query, per_page: String(EACH), page: String(page), ...(lang === 'es' && { locale: 'es-ES' }), ...(shape && { orientation: shape }), ...(kind === 'video' && { size: 'medium' }) })
  const found = await get('pexels', `https://api.pexels.com/v1/${kind === 'video' ? 'videos/' : ''}search?${params}`, { Authorization: key })
  if (kind === 'image') {
    return (found.photos ?? []).map((p: Row) => ({
      id: `pexels-foto-${p.id}`, source: 'Pexels', kind, title: p.alt || titleOf(p.url), author: p.photographer ?? '', page: p.url, width: p.width, height: p.height, thumb: p.src.medium, frames: [], files: [{ url: p.src.original, width: p.width, height: p.height }],
    }))
  }
  return (found.videos ?? []).map((v: Row) => ({
    id: `pexels-${v.id}`, source: 'Pexels', kind, title: titleOf(v.url), author: v.user?.name ?? '', page: v.url, duration: v.duration, width: v.width, height: v.height, thumb: v.image,
    frames: some((v.video_pictures ?? []).map((p: Row) => p.picture), 3),
    files: (v.video_files ?? []).filter((f: Row) => f.file_type === 'video/mp4' && f.width && f.height).map((f: Row) => ({ url: f.link, width: f.width, height: f.height, fps: f.fps ?? undefined })),
  }))
}
async function pixabay(key: string, { query, kind, shape, page, lang }: Ask): Promise<Item[]> {
  const params = new URLSearchParams({ key, q: query.slice(0, 100), per_page: String(EACH), page: String(page), lang, safesearch: 'true', ...(kind === 'image' && { image_type: 'photo', ...(shape && { orientation: shape === 'portrait' ? 'vertical' : 'horizontal' }) }) })
  const found = await get('pixabay', `https://pixabay.com/api/${kind === 'video' ? 'videos/' : ''}?${params}`)
  const base = (h: Row) => ({ source: 'Pixabay', kind, title: h.tags ?? '', author: h.user ?? '', page: h.pageURL })
  if (kind === 'image') return (found.hits ?? []).map((h: Row) => {
    const k = Math.min(1, 1280 / Math.max(h.imageWidth, h.imageHeight)) // lo más grande que dan
    return { id: `pixabay-foto-${h.id}`, ...base(h), width: h.imageWidth, height: h.imageHeight, thumb: h.webformatURL, frames: [], files: [{ url: h.largeImageURL, width: Math.round(h.imageWidth * k), height: Math.round(h.imageHeight * k) }] }
  })
  return (found.hits ?? []).flatMap((h: Row) => {
    const files = Object.values(h.videos ?? {}).filter((f) => (f as Row).url && (f as Row).width) as Row[]
    if (!files.length) return []
    const big = files.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a))
    // No deja pedirlos por forma.
    if (shape && (shape === 'portrait') !== (big.height > big.width)) return []
    return [{ id: `pixabay-${h.id}`, ...base(h), duration: h.duration, width: big.width, height: big.height, thumb: big.thumbnail, frames: [], files: files.map(({ url, width, height }) => ({ url, width, height })) }]
  })
}

/** Uno de cada banco, por turnos. */
const weave = (lists: Item[][]) => Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.flatMap((l) => (l[i] ? [l[i]] : []))).flat()

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { data, error } = await admin.auth.getUser((req.headers.get('Authorization') ?? '').replace('Bearer ', ''))
    if (error || !data.user) return json({ code: 'auth' }, 401)
    const body = await req.json().catch(() => ({}))

    if (typeof body.url === 'string') {
      const url = URL.canParse(body.url) ? new URL(body.url) : null
      if (url?.protocol !== 'https:' || !HOSTS.includes(url.hostname)) return json({ code: 'bad-url' }, 400)
      const file = await fetch(url, { redirect: 'error' })
      if (!file.ok || !file.body) { await file.body?.cancel(); return json({ code: 'down' }, 502) }
      const length = file.headers.get('content-length')
      return new Response(file.body, { headers: { ...cors, 'Content-Type': 'application/octet-stream', ...(length && { 'Content-Length': length }) } })
    }

    const keys = { pexels: Deno.env.get('PEXELS_API_KEY')?.trim(), pixabay: Deno.env.get('PIXABAY_API_KEY')?.trim() }
    if (!keys.pexels && !keys.pixabay) return json({ code: 'no-key' })
    const query = typeof body.query === 'string' ? body.query.trim().slice(0, 100) : ''
    if (!query) return json({ code: 'empty' }, 400)
    const ask: Ask = { query, kind: body.kind === 'image' ? 'image' : 'video', shape: ['portrait', 'landscape'].includes(body.shape) ? body.shape : '', page: Math.min(40, Math.max(1, Math.floor(Number(body.page)) || 1)), lang: body.lang === 'es' ? 'es' : 'en' }
    const asked = await Promise.allSettled([...(keys.pexels ? [pexels(keys.pexels, ask)] : []), ...(keys.pixabay ? [pixabay(keys.pixabay, ask)] : [])])
    const lists = asked.flatMap((a) => (a.status === 'fulfilled' ? [a.value] : []))
    const failed = asked.find((a) => a.status === 'rejected') as PromiseRejectedResult | undefined
    if (!lists.length) return json({ code: failed?.reason?.code ?? 'down' })
    return json({ items: weave(lists) })
  } catch (e) {
    console.error('stock', e instanceof Error ? e.message : e)
    return json({ code: 'failed' }, 500)
  }
})
