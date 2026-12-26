/** Tablero: se toca una pieza y luego la casilla. Se ve desde el lado de `side`. */
const NAMES = { p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey' }

export default function Board({ chess, side, selected, targets, last, hint, wrong, onTap }) {
  const rows = side === 'w' ? chess.board() : chess.board().map((row) => [...row].reverse()).reverse()
  const files = side === 'w' ? 'abcdefgh' : 'hgfedcba'
  return (
    <div role="group" aria-label="Tablero" className={`grid select-none grid-cols-8 overflow-hidden rounded-lg ${wrong ? 'animate-shake' : ''}`}>
      {rows.flatMap((row, r) => row.map((piece, f) => {
        const rank = side === 'w' ? 8 - r : r + 1
        const square = files[f] + rank
        const dark = (r + f) % 2 === 1
        const marked = square === selected || square === hint
        return (
          <button
            key={square}
            type="button"
            aria-label={piece ? `${square}, ${NAMES[piece.type]} ${piece.color === 'w' ? 'blanco' : 'negro'}` : square}
            aria-pressed={square === selected}
            onClick={() => onTap(square)}
            className="relative aspect-square touch-manipulation"
            style={{ background: dark ? 'var(--board-dark)' : 'var(--board-light)' }}
          >
            {(marked || last?.includes(square)) && <span className={`absolute inset-0 ${marked ? 'bg-primary/60' : 'bg-primary/25'}`} />}
            {piece && <svg className="absolute inset-0 h-full w-full" aria-hidden="true"><use href={`/chess-pieces.svg#${piece.color}${piece.type}`} /></svg>}
            {targets.includes(square) && <span className={`absolute rounded-full ${piece ? 'inset-0.5 border-4 border-primary/60' : 'inset-[36%] bg-primary/60'}`} />}
          </button>
        )
      }))}
    </div>
  )
}
