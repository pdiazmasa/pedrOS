/** Lecciones. Ejercicios creados y comprobados con Stockfish. `line`: tus jugadas válidas y, en medio, la respuesta del rival. */
export const LESSONS = [
  {
    title: "Mate con la dama",
    idea: "La dama da mate casi siempre pegada al rey y protegida por otra pieza. Antes de mover, mira qué casillas le quedan al rey.",
    exercises: [
      {"task": "Mate en 1", "fen": "4r2k/5Q2/5Ppp/8/1p1P4/8/3N3P/5R1K w - - 0 41", "line": [["f7g7"]], "last": "g7g6"},
      {"task": "Mate en 1", "fen": "8/1N5k/5rp1/pP4Q1/P1pq3P/K5n1/3N4/8 b - - 1 41", "line": [["d4a1"]], "last": "b3a3"},
      {"task": "Mate en 1", "fen": "4r3/4k3/4b2p/5pp1/P1PQ4/7P/5PP1/3RR1K1 w - - 1 35", "line": [["d4g7"]], "last": "f6e7"},
    ],
  },
  {
    title: "Piezas gratis",
    idea: "Antes de cada jugada, busca una pieza rival que nadie defienda. A tu nivel, es lo que más partidas gana.",
    exercises: [
      {"task": "Gana una pieza", "fen": "3n2Br/2p5/p4k2/2P4R/7K/8/7P/8 b - - 0 41", "line": [["h8g8"]], "last": "e5h5"},
      {"task": "Gana una pieza", "fen": "7r/1k3Np1/1p5p/P5p1/1P6/7P/5P2/3K4 w - - 3 43", "line": [["f7h8"]], "last": "c8b7"},
      {"task": "Gana una pieza", "fen": "8/2p4k/6p1/1P1r3P/p4Q2/P7/1P1bK3/8 b - - 2 42", "line": [["d2f4"]], "last": "e3e2"},
    ],
  },
  {
    title: "Mate con la torre",
    idea: "La torre controla una fila o columna entera. Busca un jaque en el que el rey no pueda salir de esa línea.",
    exercises: [
      {"task": "Mate en 1", "fen": "3r2k1/2r5/6p1/8/1p2Kb1n/2P2P2/PP3P2/3B4 b - - 3 36", "line": [["c7c4"]], "last": "e2d1"},
      {"task": "Mate en 1", "fen": "7Q/1p1k1p1p/3B2p1/2p2b2/2r5/8/1P1b1P2/K6R b - - 2 42", "line": [["c4a4"]], "last": "b1a1"},
      {"task": "Mate en 1", "fen": "1R6/pp4kp/6p1/b5r1/3r4/5P2/PP6/5R1K b - - 4 38", "line": [["d4h4"]], "last": "g1h1"},
    ],
  },
  {
    title: "Cambios que convienen",
    idea: "Peón 1, caballo y alfil 3, torre 5, dama 9. Si lo que comes vale más que lo que pierdes, el cambio te conviene.",
    exercises: [
      {"task": "Gana en el cambio", "fen": "8/4n3/6pp/8/PrR1qkPP/1P6/5P1K/4R3 w - - 3 41", "line": [["e1e4"]], "last": "e6e4"},
      {"task": "Gana en el cambio", "fen": "8/1n2bk2/3p1P1p/p2P2PP/P1N5/6K1/8/8 w - - 1 43", "line": [["f6e7"]], "last": "d8e7"},
      {"task": "Gana en el cambio", "fen": "4Q1r1/2qB1pkp/6p1/1p3N2/8/5P1P/6P1/5nK1 b - - 3 32", "line": [["g6f5"]], "last": "d4f5"},
    ],
  },
  {
    title: "Repaso",
    idea: "Tres posiciones de temas que ya conoces. Mira primero los jaques, luego las capturas.",
    exercises: [
      {"task": "Mate en 1", "fen": "1r6/pp3B1p/6p1/7k/5Q1q/2P2pP1/5R1P/6K1 w - - 0 35", "line": [["f4h4"]], "last": "e7h4"},
      {"task": "Gana material", "fen": "8/5ppk/7p/8/8/3R2P1/5PKP/3r4 b - - 1 44", "line": [["d1d3"]], "last": "f1g2"},
      {"task": "Gana material", "fen": "8/2p1k2p/p1b5/3p4/PPp5/3NP2B/3K4/8 b - - 2 39", "line": [["c4d3"]], "last": "f4d3"},
    ],
  },
  {
    title: "Salva tu pieza",
    idea: "Después de cada jugada del rival, pregúntate qué amenaza. Si ataca algo valioso, llévalo a una casilla segura.",
    exercises: [
      {"task": "Salva la pieza atacada", "fen": "1r1q4/p1pb1Q2/PpPk3r/4p2B/8/R1P5/1P3PRP/4K3 b - - 0 22", "line": [["d7e6"]]},
      {"task": "Salva la pieza atacada", "fen": "r1b2kr1/pp2pp2/2pp4/2qP3p/2B5/3Q1P2/PbP1N1P1/R3KN1R w KQ - 0 22", "line": [["a1b1", "a1d1"]]},
      {"task": "Salva la pieza atacada", "fen": "rn1qkbnr/pp1b1ppp/2p5/1B1p4/2PPp3/P3P3/1P3PPP/RNBQK1NR w KQkq - 0 6", "line": [["b5a4"]]},
    ],
  },
  {
    title: "El mate del pasillo",
    idea: "Un rey en su última fila, encerrado por sus propias piezas, cae con un jaque de torre o dama en esa fila.",
    exercises: [
      {"task": "Mate en 1", "fen": "8/8/1p1kp3/7p/1n2P3/1P6/7r/3K1Br1 b - - 3 41", "line": [["g1f1"]], "last": "e2f1"},
      {"task": "Mate en 1", "fen": "q4b2/2k5/P4p1p/7P/3p4/6P1/p3QP2/4RK2 b - - 0 44", "line": [["a8h1"]], "last": "h4h5"},
      {"task": "Mate en 1", "fen": "3k4/1Q3p2/3r2pp/1p6/3Pr3/5K1P/1P4P1/R3R3 w - - 2 34", "line": [["a1a8"]], "last": "c6d6"},
    ],
  },
  {
    title: "Horquilla de caballo",
    idea: "El caballo puede atacar dos piezas a la vez, y nadie puede ponerse en medio. Si una es el rey, la otra cae.",
    exercises: [
      {"task": "Ataca dos cosas a la vez", "fen": "3r1k1r/1B3pb1/7p/p1q5/8/P1N2Q2/RPnNK1PP/7R b - - 2 25", "line": [["c2d4"], "e2d1", ["d4f3"]], "last": "e1e2"},
      {"task": "Ataca dos cosas a la vez", "fen": "6r1/p3n1r1/1pk1b3/4Q2p/1R2PK2/P1P2P2/6PP/3R4 b - - 7 31", "line": [["e7g6"], "f4e3", ["g6e5"]], "last": "b1b4"},
      {"task": "Ataca dos cosas a la vez", "fen": "r2k3r/2bb3p/2pNp1pq/p1QnPp2/P2P4/7P/5PP1/RR4K1 w - - 2 35", "line": [["d6f7"], "d8c8", ["f7h6"]], "last": "e8d8"},
    ],
  },
  {
    title: "Mate con el caballo",
    idea: "El jaque de caballo no se puede tapar. Si el rey no tiene salida y nadie come el caballo, es mate.",
    exercises: [
      {"task": "Mate en 1", "fen": "7N/1p4p1/7k/5Q2/p1P2n2/8/pB1P2PP/4RK1R w - - 3 37", "line": [["h8f7"]], "last": "h7h6"},
      {"task": "Mate en 1", "fen": "5rk1/5p1p/4bP1p/1p1n4/1bp5/p5P1/2K3QP/R4q2 b - - 1 30", "line": [["d5e3"]], "last": "d1c2"},
      {"task": "Mate en 1", "fen": "4k3/3n1p1p/1qp3rB/P5p1/1P3n2/2P1pPPb/4B2P/6KR b - - 0 35", "line": [["f4e2"]], "last": "a4a5"},
    ],
  },
  {
    title: "Repaso",
    idea: "Tres posiciones de temas que ya conoces. Mira primero los jaques, luego las capturas.",
    exercises: [
      {"task": "Mate en 1", "fen": "4r3/1p3P1k/p7/P6p/4r3/3bp2q/1P6/3R2K1 b - - 0 42", "line": [["e4g4"]], "last": "f6f7"},
      {"task": "Gana material", "fen": "rn2q2r/5k1N/p5pp/1Pnp1p2/2NP4/B4P2/5KPP/R3R3 w - - 4 37", "line": [["c4d6"], "f7g7", ["d6e8"]], "last": "f6f7"},
      {"task": "Mate en 1", "fen": "7k/B1q2Qp1/8/1p6/P4n2/R6P/BP3R2/7K w - - 1 32", "line": [["f7g8"]], "last": "g8h8"},
    ],
  },
  {
    title: "Saca tus piezas",
    idea: "Al empezar: un peón al centro y después caballos y alfiles. No muevas dos veces la misma pieza sin motivo.",
    exercises: [
      {"task": "Saca un caballo o un alfil", "fen": "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2", "line": [["g1f3", "b1c3", "f1c4", "g1e2", "f1e2"]]},
      {"task": "Saca un caballo o un alfil", "fen": "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2", "line": [["g8f6", "b8c6"]]},
      {"task": "Saca un caballo o un alfil", "fen": "rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq - 0 3", "line": [["g1f3", "b1c3", "c1f4", "c1d2", "b1d2"]]},
    ],
  },
  {
    title: "Enroca pronto",
    idea: "El enroque protege al rey y activa la torre. Toca el rey y llévalo dos casillas hacia la torre.",
    exercises: [
      {"task": "Enroca", "fen": "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4", "line": [["e1g1"]]},
      {"task": "Enroca", "fen": "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQK2R b KQkq - 0 5", "line": [["e8g8"]]},
      {"task": "Enroca", "fen": "rnbqk2r/ppp2ppp/3bpn2/3p4/3P4/3BPN2/PPP2PPP/RNBQK2R w KQkq - 2 5", "line": [["e1g1"]]},
    ],
  },
  {
    title: "Evita el mate",
    idea: "Si el rival amenaza mate, defiende esa casilla, tápala, come al atacante o dale una salida a tu rey.",
    exercises: [
      {"task": "Te amenazan mate: evítalo", "fen": "6k1/5p1p/1pr2P2/r6p/p3N3/P4P2/4B1K1/3R4 b - - 4 34", "line": [["c6c8", "h7h6", "a5a8"]]},
      {"task": "Te amenazan mate: evítalo", "fen": "4k3/n1Q5/4p3/1p4B1/rp1P4/5b2/1PK2PPP/6r1 b - - 1 33", "line": [["a7c6", "b4b3"]]},
      {"task": "Te amenazan mate: evítalo", "fen": "2k5/2p3p1/p6p/P1q4n/3NQ3/2N5/2P2KbB/1R6 b - - 0 34", "line": [["g2e4"]]},
    ],
  },
  {
    title: "La escalera",
    idea: "Dos torres se turnan: una le cierra una línea al rey y la otra le da jaque en la siguiente, hasta el borde.",
    exercises: [
      {"task": "Da mate", "fen": "4R3/8/8/2K5/8/8/R7/7k w - - 0 1", "line": [["e8e1"]]},
      {"task": "Da mate", "fen": "5R2/8/3K4/8/2R5/8/8/k7 w - - 0 1", "line": [["c4b4"], "a1a2", ["f8a8"]]},
      {"task": "Da mate", "fen": "8/R7/8/4R3/7k/8/2K5/8 w - - 0 1", "line": [["a7g7"], "h4h3", ["e5h5"]]},
    ],
  },
  {
    title: "Repaso",
    idea: "Tres posiciones de temas que ya conoces. Mira primero los jaques, luego las capturas.",
    exercises: [
      {"task": "Mate en 1", "fen": "r1R4r/p2k1pp1/Bp6/2B1pP1p/1n2n3/5N1P/P5P1/6K1 w - - 0 29", "line": [["f3e5"]], "last": "e7d7"},
      {"task": "Te amenazan mate: evítalo", "fen": "n5k1/3q1Rp1/p1p1r3/4b3/6K1/4P3/PPQB4/5R2 b - - 1 34", "line": [["e6g6"]]},
      {"task": "Da mate", "fen": "8/6k1/8/4K3/8/2R5/8/5R2 w - - 0 1", "line": [["c3g3"], "g7h7", ["f1h1"]]},
    ],
  },
  {
    title: "Doble ataque con la dama",
    idea: "La dama ataca en todas direcciones. Busca una casilla desde la que dé jaque y a la vez ataque una pieza suelta.",
    exercises: [
      {"task": "Ataca dos cosas a la vez", "fen": "r1b1k3/3p3p/1p2p3/p5Q1/2PP4/2Nqp2N/PP4PP/2R1K3 b q - 3 24", "line": [["d3d2"], "e1f1", ["d2c1"]], "last": "d1e1"},
      {"task": "Ataca dos cosas a la vez", "fen": "4r3/4n2k/1p1r1ppp/2p1p3/2Q1P3/PN1B1q1P/2K2bP1/1R6 w - - 1 42", "line": [["c4f7"], "h7h8", ["f7e8"]], "last": "g3f3"},
      {"task": "Ataca dos cosas a la vez", "fen": "r1b1r3/ppqnkppp/8/8/2pP2n1/2P1BN2/1PQ1BPPP/R3K2R w - - 0 17", "line": [["c2e4"], "e7f8", ["e4g4"]], "last": "d5c4"},
    ],
  },
  {
    title: "La clavada",
    idea: "Una pieza está clavada si, al moverse, deja al descubierto otra más valiosa. Aprovecha que no puede escapar.",
    exercises: [
      {"task": "Gana material", "fen": "8/3k2p1/1pr3p1/p2prb2/P2p4/1P3PPp/3K3P/2R2B1R w - - 0 34", "line": [["f1b5"], "d7d8", ["c1c6", "b5c6"]], "last": "e8e5"},
      {"task": "Gana material", "fen": "r7/2p3qk/n1Pr4/p4R1p/P2Np1bP/1p2B1P1/1P3QP1/1K5R w - - 4 34", "line": [["f5f7"], "a6b4", ["f7g7"]], "last": "g8g7"},
      {"task": "Gana material", "fen": "r3r1k1/p4p2/1pp3p1/4b2n/q1PBP2P/P1PPQ2B/3K4/R3R3 b - - 9 35", "line": [["e5f4"], "h3g4", ["f4e3"]], "last": "c2d2"},
    ],
  },
  {
    title: "Mate con el alfil",
    idea: "El alfil da mate en diagonal cuando otras piezas ya le quitan al rey las demás casillas.",
    exercises: [
      {"task": "Mate en 1", "fen": "1rr4k/2p1B2p/p2n4/P5RP/2pN4/2Kn4/P5P1/4R3 w - - 1 38", "line": [["e7f6"]], "last": "g8h8"},
      {"task": "Mate en 1", "fen": "rnbk4/5Q2/1pp1pp2/p4B2/P2P1B1N/8/1P3PpP/R3R1K1 w - - 1 25", "line": [["f4c7"]], "last": "d7d8"},
      {"task": "Mate en 1", "fen": "r1b2r1k/p3N1np/1p3p1B/7N/8/P2p2P1/1PP4P/R5K1 w - - 0 29", "line": [["h6g7"]], "last": "e6g7"},
    ],
  },
  {
    title: "Coronar",
    idea: "Un peón que llega al final se convierte en dama. A veces basta con avanzar en el momento justo.",
    exercises: [
      {"task": "Consigue una dama", "fen": "7R/P4pk1/3r4/3Bq3/4P2p/6Pp/5P1K/8 w - - 1 44", "line": [["a7a8q"]], "last": "h7g7"},
      {"task": "Consigue una dama", "fen": "2r5/3Pkp2/p3pq2/1n5p/pP5p/5PP1/3R4/3R3K w - - 0 41", "line": [["d7c8q"]], "last": "h8c8"},
      {"task": "Consigue una dama", "fen": "6kN/1p1b2p1/3Q1n2/r1n4B/p7/3P4/pB1P2PP/1R3K1R b - - 3 30", "line": [["a2b1q"]], "last": "f3h5"},
    ],
  },
  {
    title: "Repaso",
    idea: "Tres posiciones de temas que ya conoces. Mira primero los jaques, luego las capturas.",
    exercises: [
      {"task": "Mate en 1", "fen": "2rr4/4ppk1/p5pb/7p/4P2P/2P3PK/P2qb3/R1R5 b - - 1 36", "line": [["e2g4"]], "last": "c2c1"},
      {"task": "Gana material", "fen": "r1bqkbnr/pp2pppp/2np4/1B6/3pP3/5N1P/PPP2PP1/RNBQK2R b KQkq - 1 5", "line": [["d8a5"], "c2c3", ["a5b5"]], "last": "f1b5"},
      {"task": "Salva la pieza atacada", "fen": "4r3/pB3k2/1q1b1Bpp/2pP4/4b3/1P3Q2/P1PP1P1P/R3K2R w KQ - 0 20", "line": [["f3c3"]]},
    ],
  },
  {
    title: "La enfilada",
    idea: "Ataca en línea a una pieza valiosa: cuando se aparta, comes la que tenía detrás.",
    exercises: [
      {"task": "Gana material", "fen": "6k1/1N4p1/8/3p1P1n/P4P2/5P2/1B3K2/4r3 b - - 2 45", "line": [["e1b1"], "b2d4", ["b1b7", "b1b4"]], "last": "g1f2"},
      {"task": "Gana material", "fen": "7r/6p1/4k1qp/R4p2/4N3/1p2PB2/1P1K1PPP/8 w - - 8 42", "line": [["a5a6"], "e6e5", ["a6g6", "a6a5"]], "last": "e5e6"},
      {"task": "Gana material", "fen": "7k/pp6/4ppr1/2P1PP1p/1P6/P6P/8/R2K4 b - - 0 37", "line": [["g6g1"], "d1e2", ["g1a1"]], "last": "g4f5"},
    ],
  },
  {
    title: "Quita al defensor",
    idea: "Si una pieza depende de un solo defensor, come primero al defensor.",
    exercises: [
      {"task": "Gana material", "fen": "4rrk1/pp1n1p1p/5bp1/q3Nb2/3P4/1BN2Q1P/PP3P2/2R2RK1 w - - 0 21", "line": [["e5d7"], "f5d7", ["f3f6"]], "last": "g7f6"},
      {"task": "Gana material", "fen": "3r1r2/n1p3pk/1p4qp/pP2p2P/P1Q2nB1/3P2P1/1R3PK1/2B2R2 w - - 1 30", "line": [["c4f4"], "e5f4", ["h5g6"]], "last": "d5f4"},
      {"task": "Gana material", "fen": "3rk2r/1Qpnnp1p/1q3bp1/pp2p1P1/2P4N/PP2P2P/1B3P2/1R2KB1R w k - 0 25", "line": [["b7b6"], "c7b6", ["g5f6"]], "last": "g7f6"},
    ],
  },
  {
    title: "Ataque a la descubierta",
    idea: "Al mover una pieza, abres la línea de otra que estaba detrás. El rival no puede atender las dos amenazas.",
    exercises: [
      {"task": "Gana material", "fen": "r1b1k3/1p3ppp/pN1Q4/4n3/5q2/3B4/PP4PP/R3K2R b - - 8 30", "line": [["e5f3"], "e1f2", ["f4d6"]], "last": "f1e1"},
      {"task": "Gana material", "fen": "r4b1r/1N1bkp1p/2pNp1p1/p2nP3/Pn1P3q/4B2P/3Q1PP1/R4RK1 w - - 5 27", "line": [["e3g5"], "h4g5", ["d2g5"]], "last": "e8e7"},
      {"task": "Gana material", "fen": "r1bq1rk1/1p1pbppp/p3pn2/n1pP4/2P5/N3PN2/PP2BPPP/R1BQ1K1R w - - 1 9", "line": [["d5d6"], "e7d6", ["d1d6"]], "last": "c6a5"},
    ],
  },
  {
    title: "Rey y dama contra rey",
    idea: "La dama encierra al rey en el borde y tu rey se acerca a ayudar. Cuidado con dejarlo sin jugadas: sería tablas.",
    exercises: [
      {"task": "Da mate", "fen": "8/8/8/8/8/8/8/k1K3Q1 w - - 0 1", "line": [["g1a7"]]},
      {"task": "Da mate", "fen": "4k3/8/3Q2K1/8/8/8/8/8 w - - 0 1", "line": [["d6c7"], "e8f8", ["c7d8", "c7f7"]]},
      {"task": "Da mate", "fen": "8/8/8/8/3K4/k7/7Q/8 w - - 0 1", "line": [["d4c4"], "a3a4", ["h2a2"]]},
    ],
  },
  {
    title: "Repaso",
    idea: "Tres posiciones de temas que ya conoces. Mira primero los jaques, luego las capturas.",
    exercises: [
      {"task": "Gana material", "fen": "r1k2b1r/1p2R3/5pp1/1p1p3p/1PnP3P/P2B1P2/5KP1/1RB5 w - - 1 23", "line": [["e7e8"], "c8d7", ["e8a8"]], "last": "d7c8"},
      {"task": "Da mate", "fen": "7R/8/8/8/8/4K3/8/6k1 w - - 0 1", "line": [["e3f3"], "g1f1", ["h8h1"]]},
      {"task": "Da mate", "fen": "8/8/8/8/8/8/8/1Q2K2k w - - 0 1", "line": [["e1f2"], "h1h2", ["b1h7"]]},
    ],
  },
  {
    title: "Rey y peón",
    idea: "En los finales, el rey va delante y le abre camino al peón. Solo una o dos jugadas ganan.",
    exercises: [
      {"task": "Encuentra la jugada que gana", "fen": "8/8/8/2k5/4K3/3P4/8/8 w - - 0 1", "line": [["e4e5"]]},
      {"task": "Encuentra la jugada que gana", "fen": "8/8/8/8/8/2kP4/5K2/8 w - - 0 1", "line": [["f2e3"]]},
      {"task": "Encuentra la jugada que gana", "fen": "2k5/4K3/8/2P5/8/8/8/8 w - - 0 1", "line": [["e7d6"]]},
    ],
  },
  {
    title: "Rey y torre contra rey",
    idea: "Pon tu rey frente al suyo, con una fila en medio, y da jaque con la torre en el borde.",
    exercises: [
      {"task": "Da mate", "fen": "8/6R1/8/8/8/1K6/8/k7 w - - 0 1", "line": [["g7g1"]]},
      {"task": "Da mate", "fen": "8/k1K5/3R4/8/8/8/8/8 w - - 0 1", "line": [["d6e6"], "a7a8", ["e6a6"]]},
      {"task": "Da mate", "fen": "k7/8/8/2K5/8/7R/8/8 w - - 0 1", "line": [["c5b6"], "a8b8", ["h3h8"]]},
    ],
  },
  {
    title: "Mate en dos",
    idea: "Busca un jaque que obligue al rey a ir justo donde lo rematas. Mira siempre primero los jaques.",
    exercises: [
      {"task": "Mate en 2", "fen": "3k4/p1p2pP1/2p1bN1Q/P7/4Pn2/8/6PK/8 w - - 0 42", "line": [["g7g8q"], "d8e7", ["g8f8"]], "last": "c8d8"},
      {"task": "Mate en 2", "fen": "rn4r1/1k2B3/1P5p/1P1N4/3R4/5P2/5P1P/R6K b - - 0 34", "line": [["a8a1"], "d4d1", ["a1d1"]], "last": "a3e7"},
      {"task": "Mate en 2", "fen": "2k5/1pp2r2/6p1/p2p2P1/7P/8/r7/b3K1NR b - - 1 31", "line": [["a1c3"], "e1d1", ["f7f1"]], "last": "d1e1"},
    ],
  },
  {
    title: "Entregar para dar mate",
    idea: "A veces se regala una pieza para abrir camino al rey rival. Solo si ves el mate detrás.",
    exercises: [
      {"task": "Mate en 2", "fen": "4r1k1/ppb2p1p/n1p2p2/8/KPb1P2P/P1N5/6P1/3R3R b - - 3 29", "line": [["b7b5"], "c3b5", ["c6b5"]], "last": "f1d1"},
      {"task": "Mate en 2", "fen": "1r5k/5ppp/b2P3q/8/PB2Q3/1Pp4P/2B2PP1/2R1R1K1 w - - 5 35", "line": [["e4e8"], "b8e8", ["e1e8"]], "last": "e2a6"},
      {"task": "Mate en 2", "fen": "3r1r2/1p1bbpkp/4pN2/p3n1pQ/2Pp4/PP1P4/3N1PBK/R3R3 w - - 0 26", "line": [["h5h7"], "g7f6", ["d2e4"]], "last": "c6e5"},
    ],
  },
  {
    title: "Repaso",
    idea: "Tres posiciones de temas que ya conoces. Mira primero los jaques, luego las capturas.",
    exercises: [
      {"task": "Mate en 2", "fen": "8/3k2p1/1p3pp1/p3b3/4P3/PP4P1/3pKP2/2r5 b - - 2 35", "line": [["d2d1q"], "e2e3", ["c1c3"]], "last": "f1e2"},
      {"task": "Encuentra la jugada que gana", "fen": "8/5K2/8/2kP4/8/8/8/8 w - - 0 1", "line": [["f7e6"]]},
      {"task": "Mate en 2", "fen": "3r3r/Npkq1b2/2p2p1b/6Np/1Q2P3/2R5/PPP2PPP/1K2R3 b - - 8 23", "line": [["d7d1"], "e1d1", ["d8d1"]], "last": "f3g5"},
    ],
  },
]
