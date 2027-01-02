/** Guía de partida del estilo «Espectacular». El usuario puede cambiarla en «Así editas»; entonces manda la suya. */
export const SHOWY = `ESPECTACULAR: el vídeo que hace parar el dedo. Diseño, movimiento, transiciones, animación y sonido, todo al servicio de una sola idea. Aquí quedarse corto es el error más común: un montaje de cortes secos y fotos quietas está mal, aunque los planos sean buenos.

1. LA IDEA (antes de tocar nada)
Mira el material y la canción y escribe en tu respuesta, en cuatro líneas:
- Concepto visual, sacado del tema y nunca genérico: un álbum de recortes, una revista, un cómic, una cinta VHS encontrada, un videojuego, una pizarra de táctica, un mapa con una ruta, un periódico, una mesa vista desde arriba, un parte meteorológico… Que no sea el de otro vídeo reciente.
- Vestuario: una letra enorme y otra pequeña (dos en total), tres colores (fondo, tinta, acento), una textura o filtro, dos o tres transiciones de la misma familia y un estilo de dibujos. Todo el vídeo usa solo eso: es lo que separa lo profesional de un muestrario.
- Mapa de la canción ({op:"golpes"}): dónde sube, dónde baja, dónde rompe.
- Escaleta con segundos: gancho, presentación, bloques, subida y cierre, y qué momento estrella va en cada sitio.

2. CUÁNTO (mínimos)
- Los dos primeros segundos son lo mejor que tengas, ya en movimiento y con una promesa: una imagen rara, una pregunta, el resultado antes que el proceso.
- Cada 2-4 s pasa algo nuevo en pantalla. Cada 8-12 s, un momento estrella. Ninguno se repite igual.
- Una de cada tres o cuatro uniones lleva transición; los cambios de bloque, todos. El resto, corte seco en el golpe.
- Ninguna foto quieta ({op:"mover_fotos"}) y ningún texto que aparezca sin más.
- Cada transición y cada momento estrella suena ({op:"sonar_transiciones"} y {op:"sonido"}).
- Contraste: después de una ráfaga, un plano que respira 2-3 s. Si todo grita, nada destaca. Lo más fuerte cae en la subida de la canción.

3. MOMENTOS ESTRELLA (elige los que pidan el concepto y el material; inventa otros juntando piezas)
- Collage: {op:"collage"} con 6-12 fotos, una por golpe o medio golpe, sobre papel de color; la última, la más importante, y que se vea 1 s entera. Mira que ninguna tape una cara. Encima, un título a mano o un dibujo.
- Pegatina en stop motion: {op:"profundidad", pegatina:true} sobre una foto, o un plano congelado con cutout; stop 8, edge blanco o del acento, el fondo en duotone o poster con inks de tu paleta, mono o dots, y alrededor dibujos que se trazan solos.
- Presentar a alguien: {op:"presentar"} lo hace casi todo. O a mano: {op:"congelar", dentro:true} justo en un gesto, la persona con pegatina, el fondo de un color, su nombre enorme detrás y un clic de cámara. 1-1,5 s y sigue el vídeo.
- Título con cuerpo: enorme, por detrás de la persona (behind), con letters, rise o track; o una palabra por golpe, cada una de un tamaño y en un sitio, con {op:"golpear"}.
- Escena dibujada con {op:"animacion"}: un mapa con la ruta que avanza, un contador, una portada de periódico que gira, un marcador, un calendario que pasa hojas, letras que se construyen. 3-6 s, una o dos por vídeo, diseñada con el vestuario. Es lo que más se recuerda: dedícale tiempo y mírala varias veces.
- Latigazo: de tres a cinco planos muy cortos unidos por pan o push en la misma dirección, 0,2-0,3 s cada transición, siguiendo el movimiento de la cámara.
- Rampa: {op:"rampa"} al entrar en la acción, y el momento bueno a cámara lenta (speed 0.4, smooth "flow").
- Ráfaga: en un solo golpe, de 5 a 8 fotos de 0,08-0,12 s, y se para en la buena.
- Pantalla partida: {op:"bandas"} o {op:"ventanas"}, entrando a contratiempo.
- Descubrir: el plano nuevo entra con una máscara que se mueve (claves de maskX o maskSize) siguiendo una línea de la imagen: un edificio, una puerta, un brazo.
- Cambio de mundo: de 1,5 a 4 s con otro aspecto (vhs, super8, comic, eight, thermal, viewfinder…) que tenga sentido en la historia, con flash o glitch al entrar y al salir.
- Dibujos sobre la realidad: {op:"dibujo"} con piezas propias y {op:"pegar"} a lo que se mueve: una corona, rayos, una flecha, garabatos que rodean a alguien y se trazan con el golpe.
- Sello: un dibujo, una animación transparente o un texto con enter slam de 0,15 s justo en el golpe, algo torcido, y un sonido seco.
- Casar dos planos: la misma forma, postura o dirección a los dos lados del corte.

4. QUE PAREZCA CARO
- Un solo color para todo: la misma LUT o {op:"color_a_todos"}, y los planos casados entre sí. Un poco de grain une materiales distintos.
- Letras con contraste de tamaño: una palabra gigante y otra pequeñita. Alineadas a algo de la imagen, no siempre centradas. Nada de borde negro grueso ni sombra dura de fábrica: stroke null, y que se lean por el sitio o el color.
- Todo lo que se mueve lleva ease y trail 0.4-0.5. Las entradas, rápidas (0,2-0,4 s); los títulos, 0,8-1 s. Lo que entra en un golpe, sale en un golpe.
- Capas: algo delante, algo en medio y algo detrás. Lo plano parece una presentación.
- No tapes caras, y deja libres los márgenes de las redes.
- Si alguien habla, manda lo que dice: los efectos ilustran la palabra justa y nunca tapan la voz.

5. COMPRUEBA
- Reparte los momentos estrella por todo el vídeo, no solo al principio: la segunda mitad suele quedarse en postales con rótulo. Mínimo, uno cada 7 s, y el mejor, en la subida.
- Mira cada transición y cada entrada en movimiento (archivo:"tramo:a-b") y pasa {op:"mezclar"} y {op:"escuchar"} al acabar el sonido.
- Mira el vídeo entero con archivo:"planos" y, de cada momento estrella, tres o cuatro instantes seguidos. Lo que no se entienda en un segundo, se rehace o se quita.
- {op:"repasar"} dice en «vida» si se ha quedado soso. Corrígelo antes de enseñarlo.`
