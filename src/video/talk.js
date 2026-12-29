/** Limpiar lo que se dice: pausas, muletillas y repeticiones. Trabaja con palabras: [{ w, in, out }], en segundos del original. */
const plain = (w) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '')
const PURE = /^(e+h+m*|e+m+|m{2,}|h+m+|ejem|a+h+|u+h+m*|u+m+)$/ // sonidos que no son palabras
const SOFT = ['o sea', 'sabes', 'vale', 'en plan', 'digamos', 'bueno', 'pues', 'a ver', 'tipo', 'claro', 'eso'].map((p) => p.split(' '))
// Las que se repiten por trabarse, no por dar énfasis («muy, muy» se queda).
const SMALL = new Set('que de del el la los las lo un una unos unas y a al en con por para es son yo me se le te mi tu su pero porque como si cuando esta este ese esa hay ha he'.split(' '))

/** Muletillas: [{ from, to (índices, sin incluir), text }]. Las que también son palabras normales, solo si van sueltas. */
export function findFillers(words, extra = []) {
  const keys = words.map((x) => plain(x.w))
  const soft = [...SOFT, ...extra.map((p) => p.split(/\s+/).map(plain).filter(Boolean)).filter((p) => p.length)]
  const forced = new Set(extra.map((p) => p.split(/\s+/).map(plain).join(' ')))
  const found = []
  for (let i = 0; i < words.length; i++) {
    if (PURE.test(keys[i])) { found.push({ from: i, to: i + 1, text: words[i].w }); continue }
    const phrase = soft.find((p) => p.every((k, n) => keys[i + n] === k))
    if (!phrase) continue
    const end = i + phrase.length
    const [before, last, after] = [words[i - 1], words[end - 1], words[end]]
    const loose = (!before || /[,.;:?!…]$/.test(before.w) || words[i].in - before.out > 0.15) && (!after || /[,;:?!…]$/.test(last.w) || after.in - last.out > 0.15)
    if (loose || forced.has(phrase.join(' '))) { found.push({ from: i, to: end, text: words.slice(i, end).map((x) => x.w).join(' ') }); i = end - 1 }
  }
  return found
}

/** Palabras y frases dichas dos veces seguidas: se quita la primera, que suele ser la que salió mal. */
export function findRepeats(words) {
  const keys = words.map((x) => plain(x.w))
  const found = []
  let i = 0
  while (i < words.length - 1) {
    let hit = null
    for (let n = Math.min(14, words.length - i - 1); n >= 1 && !hit; n--) {
      for (let skip = 0; skip <= (n > 2 ? 3 : n > 1 ? 1 : 0) && !hit; skip++) {
        const second = i + n + skip
        if (second + n > words.length || keys[i] !== keys[second] || words[second].in - words[i + n - 1].out > 4) continue
        let same = 0
        for (let k = 0; k < n; k++) if (keys[i + k] === keys[second + k]) same++
        const enough = n === 1 ? SMALL.has(keys[i]) : same / n >= 0.8 && new Set(keys.slice(i, i + n)).size > 1
        if (enough) hit = { from: i, to: second, text: words.slice(i, i + n).map((x) => x.w).join(' ') }
      }
    }
    if (hit) { found.push(hit); i = hit.to } else i++
  }
  return found
}

/**
 * Qué trozos se quedan de lo que va de `from` a `to`. `level(t)`: volumen de 0 a 1 en ese segundo.
 * `silence`: pausas más largas que esto fuera. `head`/`tail`: si también se recorta lo callado del principio y del final.
 * Devuelve { kept: [[inicio, fin]], pauses, fillers, repeats, cut (segundos quitados) }.
 */
export function plan(words, { from, to, level = () => 0, silence = 0.5, fillers = true, repeats = true, extra = [], head = false, tail = false }) {
  const inside = words.filter((x) => x.out > from + 0.02 && x.in < to - 0.02)
  if (!inside.length) return { kept: [[from, to]], pauses: 0, fillers: [], repeats: [], cut: 0 }
  const twice = repeats ? findRepeats(inside) : []
  const gone = new Set(twice.flatMap((r) => Array.from({ length: r.to - r.from }, (_, k) => r.from + k)))
  const loose = (fillers ? findFillers(inside, extra) : []).filter((f) => !gone.has(f.from))
  for (const f of loose) for (let k = f.from; k < f.to; k++) gone.add(k)
  const loud = Math.max(0.015, Math.max(...inside.map((x) => level((x.in + x.out) / 2))) * 0.12)
  /** El reconocedor corta algo antes el final de las palabras: se alarga mientras se siga oyendo. */
  const until = (x, limit) => { let t = x.out; while (t < Math.min(limit, x.out + 0.3) && level(t) > loud) t += 0.02; return Math.min(limit, t + 0.1) }
  const since = (x, limit) => { let t = x.in; while (t > Math.max(limit, x.in - 0.15) && level(t) > loud) t -= 0.02; return Math.max(limit, t - 0.08) }
  const stay = inside.map((x, i) => ({ ...x, i })).filter((x) => !gone.has(x.i))
  if (!stay.length) return { kept: [], pauses: 0, fillers: loose.map((f) => f.text), repeats: twice.map((r) => r.text), cut: to - from }
  const kept = []
  let pauses = 0
  const lead = stay[0].i > 0 // se ha quitado lo primero que se decía
  const end = stay.at(-1).i < inside.length - 1
  let start = lead ? Math.min(stay[0].in, since(stay[0], inside[stay[0].i - 1].out)) : head && stay[0].in - from > silence ? since(stay[0], from) : from
  for (let k = 0; k < stay.length; k++) {
    const [now, next] = [stay[k], stay[k + 1]]
    if (!next) { kept.push([start, end ? Math.max(now.out, until(now, inside[now.i + 1].in)) : tail && to - now.out > silence ? until(now, to) : to]); break }
    const removed = next.i > now.i + 1
    const gap = next.in - now.out
    if (!removed && gap <= silence) continue
    // Pegado a algo que se quita no hay sitio para dejar aire.
    const wall = removed ? inside[now.i + 1].in : next.in
    const back = removed ? inside[next.i - 1].out : now.out
    const stop = removed ? Math.min(until(now, wall), Math.max(now.out, wall)) : until(now, next.in)
    const begin = Math.max(removed ? Math.min(since(next, back), next.in) : since(next, now.out), stop)
    if (begin - stop < 0.08) continue
    if (!removed) pauses++
    kept.push([start, stop])
    start = begin
  }
  // Un trozo que dura un suspiro se nota más que lo que quita.
  const solid = kept.filter(([a, b]) => b - a > 0.18)
  const total = solid.reduce((sum, [a, b]) => sum + b - a, 0)
  return { kept: solid, pauses, fillers: loose.map((f) => f.text), repeats: twice.map((r) => r.text), cut: to - from - total }
}

/** Quita de unos trozos lo que va de `a` a `b`: listas de [inicio, fin]. */
export function without(kept, holes) {
  return holes.reduce((list, [a, b]) => list.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, a], [b, y]].filter(([p, q]) => q - p > 0.1))), kept)
}
