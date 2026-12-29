/** Escribe con letras lo que se lee mal en cifras: «19:30» → «siete y media de la tarde», «25 %» → «veinticinco por ciento». */
const ONES = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve']
const TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa']
const HUNDREDS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos']
/** «veintiuno» → «veintiún» delante de un nombre masculino. */
const short = (text) => text.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un')

export function inWords(n) {
  if (n < 30) return ONES[n]
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ` y ${ONES[n % 10]}` : '')
  if (n === 100) return 'cien'
  if (n < 1000) return HUNDREDS[Math.floor(n / 100)] + (n % 100 ? ` ${inWords(n % 100)}` : '')
  if (n < 1e6) { const k = Math.floor(n / 1000); return (k === 1 ? 'mil' : `${short(inWords(k))} mil`) + (n % 1000 ? ` ${inWords(n % 1000)}` : '') }
  if (n < 1e12) { const m = Math.floor(n / 1e6); return (m === 1 ? 'un millón' : `${short(inWords(m))} millones`) + (n % 1e6 ? ` ${inWords(n % 1e6)}` : '') }
  return String(n).split('').map((d) => ONES[d]).join(' ')
}
const MANLY = /^(d[ií]as|mapas|planetas|programas|problemas|temas|sistemas|poemas|kilogramas|gramas|artistas|turistas)$/i // acaban en -as y son masculinas
/** Con el género de lo que va detrás: «treinta y una personas», «un truco». */
const fitting = (said, next) => (!/uno$/.test(said) || !next ? said : /as?$/i.test(next) && !MANLY.test(next) ? said.replace(/uno$/, 'una') : short(said))
const whole = (text) => Number(text.replace(/[.\s\u00a0\u202f]/g, ''))
/** «1.250,5» → «mil doscientos cincuenta coma cinco». */
function number(text) {
  const [a, b] = text.split(',')
  if (b === undefined) return inWords(whole(a))
  const zeros = b.match(/^0*/)[0].length
  return `${inWords(whole(a))} coma ${'cero '.repeat(Math.min(zeros, b.length - 1))}${inWords(Number(b))}`
}
const HOUR = ['doce', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once']
function clock(h, m) {
  const part = h < 6 ? 'de la madrugada' : h < 13 ? 'de la mañana' : h < 21 ? 'de la tarde' : 'de la noche'
  const minutes = m === 0 ? '' : m === 15 ? ' y cuarto' : m === 30 ? ' y media' : ` y ${inWords(m)}`
  return `${HOUR[h % 12]}${minutes}${h === 12 && !m ? '' : h === 12 ? ' del mediodía' : ` ${part}`}`
}
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const ORDINALS = ['', 'primer', 'segund', 'tercer', 'cuart', 'quint', 'sext', 'séptim', 'octav', 'noven', 'décim']
const N = String.raw`\d{1,3}(?:[.\u00a0\u202f]\d{3})+(?:,\d+)?|\d+(?:,\d+)?`
const UNITS = { '%': ['por ciento', 'por ciento'], '€': ['euro', 'euros'], $: ['dólar', 'dólares'], km: ['kilómetro', 'kilómetros'], m: ['metro', 'metros'], cm: ['centímetro', 'centímetros'], kg: ['kilo', 'kilos'], 'km/h': ['kilómetro por hora', 'kilómetros por hora'], min: ['minuto', 'minutos'], h: ['hora', 'horas'] }

export function speakable(text) {
  return text
    .replace(/[*_#`~]+/g, '')
    .replace(/[\p{Extended_Pictographic}\u{fe0f}\u{200d}]+/gu, ' ')
    .replace(/\b([01]?\d|2[0-3])[:.]([0-5]\d)(?!\d)(?:\s*h\b\.?)?/g, (all, h, m) => (all.includes(':') || /h/.test(all) ? clock(Number(h), Number(m)) : all))
    .replace(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/g, (all, d, m, y) => (d > 0 && d < 32 && m > 0 && m < 13 ? `${Number(d) === 1 ? 'uno' : inWords(Number(d))} de ${MONTHS[m - 1]}${y ? ` de ${inWords(Number(y))}` : ''}` : all))
    .replace(/\b(\d{1,2})\s?([ºª°])/g, (all, n, end, at, whole) => { const root = ORDINALS[Number(n)]; return root && end !== '°' ? (end === 'ª' ? `${root}a` : /er$/.test(root) && / /.test(whole[at + all.length] ?? '') ? root : `${root}o`) : all })
    .replace(new RegExp(`(${N})\\s?(km/h|km|cm|kg|min|[%€$]|[mh])(?![\\p{L}\\d])`, 'gu'), (_, n, unit) => { const [one, many] = UNITS[unit]; const said = number(n); return `${unit === '%' ? said : unit === 'h' ? said.replace(/uno$/, 'una') : short(said)} ${n === '1' ? one : many}` })
    .replace(new RegExp(`(?<![\\p{L}\\d])(${N})(?![\\p{L}\\d])(?=(?: (\\p{Ll}{3,}))?)`, 'gu'), (_, n, next) => fitting(number(n), n.includes(',') || /^(de|del|con|por|para|que|pero|como|desde|hasta|entre|sin|sobre|más|menos)$/.test(next) ? null : next))
    .replace(/&/g, ' y ').replace(/[ \t\u00a0]+/g, ' ').trim()
}

/** Trozos de una o dos frases, para leerlos de uno en uno. `gap`: pausa que va detrás, en segundos. */
export function pieces(text) {
  const out = []
  for (const line of text.split(/\n+/).map((l) => l.trim()).filter(Boolean)) {
    const sentences = line.match(/[^.!?…]+(?:[.!?…]+["»)]*|$)/g)?.map((s) => s.trim()).filter((s) => /[\p{L}\d]/u.test(s)) ?? []
    const first = out.length
    for (const s of sentences) { if (out.length > first && out.at(-1).text.length + s.length < 90) out.at(-1).text += ` ${s}`; else out.push({ text: s, gap: 0.15 }) }
    if (out.length > first) out.at(-1).gap = 0.4
  }
  return out
}
