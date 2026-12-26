import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { PRIMARY, QUIET } from '../components/ui'
import Board from './Board'

const parts = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
const REPLY = 700 // ms hasta que contesta el rival

/**
 * Una posición con su solución. `line` alterna tus jugadas buenas (lista) y la respuesta del rival:
 * [['e2e4'], 'e7e5', ['g1f3', …]]
 */
export default function Exercise({ fen, line, task, last: first, nextLabel, onNext }) {
  const side = fen.split(' ')[1]
  const [moves, setMoves] = useState([])
  const [selected, setSelected] = useState(null)
  const [hint, setHint] = useState(null)
  const [wrong, setWrong] = useState(false)
  const chess = useMemo(() => {
    const game = new Chess(fen)
    for (const uci of moves) game.move(parts(uci))
    return game
  }, [fen, moves])

  const solved = moves.length === line.length
  const mine = moves.length % 2 === 0 && !solved

  useEffect(() => {
    if (mine || solved) return undefined
    const timer = setTimeout(() => setMoves((m) => [...m, line[m.length]]), REPLY)
    return () => clearTimeout(timer)
  }, [mine, solved, line])

  const legal = selected && mine ? chess.moves({ square: selected, verbose: true }) : []

  function tap(square) {
    if (!mine) return
    setWrong(false)
    const move = legal.find((m) => m.to === square)
    if (!move) {
      setSelected(square !== selected && chess.get(square)?.color === side ? square : null)
      return
    }
    // El peón corona siempre en dama.
    const uci = selected + square + (move.promotion ? 'q' : '')
    setSelected(null)
    setHint(null)
    if (line[moves.length].includes(uci)) setMoves([...moves, uci])
    else setWrong(true)
  }

  const previous = moves.at(-1) ?? first
  const text = solved ? 'Bien' : wrong ? 'Prueba otra' : task
  return (
    <>
      <Board
        chess={chess}
        side={side}
        selected={selected}
        targets={legal.map((m) => m.to)}
        last={previous && [previous.slice(0, 2), previous.slice(2, 4)]}
        hint={hint}
        wrong={wrong}
        onTap={tap}
      />
      <div className="mt-4 flex min-h-11 items-center justify-between gap-4">
        <p role="status" className="font-semibold">{text}</p>
        {solved
          ? <button type="button" onClick={onNext} className={PRIMARY}>{nextLabel}</button>
          : <button type="button" disabled={!mine} onClick={() => { setWrong(false); setSelected(null); setHint(line[moves.length][0].slice(0, 2)) }} className={QUIET}>Pista</button>}
      </div>
    </>
  )
}
