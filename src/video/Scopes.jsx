import { useEffect, useRef, useState } from 'react'
import { Segmented } from './kit'

const [W, H] = [256, 144] // puntos que se miran del fotograma
const [OUT_W, OUT_H] = [256, 128]
const KINDS = [{ id: 'wave', label: 'Luz' }, { id: 'parade', label: 'Rojo, verde y azul' }, { id: 'vector', label: 'Color' }]
const HELP = { wave: 'De izquierda a derecha, como la imagen. Arriba, lo quemado; abajo, lo negro.', parade: 'Si un color va más alto que los otros en algo blanco, hay que corregir la temperatura.', vector: 'Cuanto más lejos del centro, más saturado. La piel cae sobre la línea.' }

function paint(target, data, kind) {
  const size = kind === 'vector' ? OUT_H : OUT_W
  const count = new Uint16Array(size * OUT_H * 3)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
    const put = (px, py, c) => { if (px >= 0 && px < size && py >= 0 && py < OUT_H) count[(py * size + px) * 3 + c]++ }
    const up = (v) => OUT_H - 1 - ((v * (OUT_H - 1)) / 255 | 0)
    if (kind === 'wave') { const p = up(0.2126 * r + 0.7152 * g + 0.0722 * b); const q = (x * size) / W | 0; put(q, p, 0); put(q, p, 1); put(q, p, 2) }
    else if (kind === 'parade') [r, g, b].forEach((v, c) => put(((c + x / W) * size) / 3 | 0, up(v), c))
    else {
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
      const [px, py] = [Math.round(size / 2 + ((b - l) / 1.8556 / 255) * size), Math.round(OUT_H / 2 - ((r - l) / 1.5748 / 255) * OUT_H)]
      if (px >= 0 && px < size && py >= 0 && py < OUT_H) { const at = (py * size + px) * 3; for (const c of [0, 1, 2]) count[at + c]++ }
    }
  }
  if (target.canvas.width !== size) Object.assign(target.canvas, { width: size, height: OUT_H })
  const image = target.createImageData(size, OUT_H)
  for (let i = 0; i < size * OUT_H; i++) {
    // En el de color, cada punto se pinta del color que representa.
    const [cb, cr] = [(i % size) / size - 0.5, 0.5 - ((i / size) | 0) / OUT_H]
    const tint = kind === 'vector' ? [0.62 + cr * 1.9, 0.62 - cb * 0.5 - cr * 1.1, 0.62 + cb * 2.2] : null
    for (let c = 0; c < 3; c++) { const v = count[i * 3 + c]; image.data[i * 4 + c] = !v ? 0 : tint ? 255 * tint[c] * Math.min(1, 0.45 + Math.log2(v + 1) * 0.1) : 60 + v * 26 }
    image.data[i * 4 + 3] = 255
  }
  target.putImageData(image, 0, 0)
  target.strokeStyle = 'rgba(255,255,255,.18)'
  target.beginPath()
  if (kind === 'vector') {
    const c = size / 2
    target.arc(c, c, c * 0.8, 0, Math.PI * 2); target.moveTo(c, 0); target.lineTo(c, size); target.moveTo(0, c); target.lineTo(size, c); target.stroke()
    // La línea de la piel.
    target.strokeStyle = 'rgba(255,200,150,.7)'; target.beginPath(); target.moveTo(c, c); target.lineTo(c + c * 0.8 * Math.cos((123 * Math.PI) / 180), c - c * 0.8 * Math.sin((123 * Math.PI) / 180))
  } else for (const v of [0.25, 0.5, 0.75]) { target.moveTo(0, OUT_H * v + 0.5); target.lineTo(size, OUT_H * v + 0.5) }
  target.stroke()
}
/** Medidores de la imagen que se ve en el visor. Cerrados no gastan nada. */
export default function Scopes() {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState('wave')
  const view = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const small = new OffscreenCanvas(W, H).getContext('2d', { alpha: false, willReadFrequently: true })
    const target = view.current.getContext('2d')
    const look = () => {
      const seen = document.querySelector('[data-stage] canvas')
      if (!seen?.width || document.hidden) return
      small.drawImage(seen, 0, 0, W, H)
      paint(target, small.getImageData(0, 0, W, H).data, kind)
    }
    look()
    const timer = setInterval(look, 200)
    return () => clearInterval(timer)
  }, [open, kind])
  return (
    <section className="space-y-2">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-xs font-semibold text-foreground-secondary"><span>Medidores</span><span aria-hidden="true">{open ? '−' : '+'}</span></button>
      {open && (
        <>
          <Segmented label="Medidor" options={KINDS} value={kind} onChange={setKind} />
          <canvas ref={view} role="img" aria-label={`Medidor: ${KINDS.find((k) => k.id === kind).label}`} className={`mx-auto block rounded bg-black ${kind === 'vector' ? 'h-40 w-40' : 'h-32 w-full'}`} />
          <p className="text-[11px] text-muted-foreground">{HELP[kind]}</p>
        </>
      )}
    </section>
  )
}
