/** Lo que Claude puede hacer en Editeitor. Las peticiones llegan del complemento (desktop/claude) a través del programa. */
import { anglesOf, castCams } from './multicam'
import { VOICES } from './speak'
import { CHANNELS, HUES, WHEELS } from './grade'
import { BANDS } from './sound'
import { CanvasSink } from 'mediabunny'
import { ANIMATIONS } from './animate'
import { hearMusic, marksOf } from './beats'
import { calmDown, hitTimes, punch, PUNCHES, WHEN } from './hits'
import { phrases, progress, study } from './catalog'
import { burst, canBurst, openWindows, sprinkle, turnOf } from './bursts'
import { chooseTakes, clean as visible, whyLeft } from './pick'
import { alikeGroups } from './similar'
import { LOOPS } from './animate'
import { MASK_KEYS, MASKS, newMask, noMask } from './mask'
import { DOODLES, LOOKS, MOVES, newDoodle, pointsOf } from './doodles'
import { newShape, SHAPES } from './shapes'
import { autoColor, findScenes, followPeople, matchColor } from './assist'
import { loadCutout } from './cutout'
import { disk, isMade } from './disk'
import { EFFECTS } from './fx'
import { LEVELS } from './steady'
import { viewNow } from './view'
import { keyTime } from './keys'
import { full, importFiles, notesOf, PEAKS, picture, preview, statusOf, waveform } from './library'
import { ADJUST, FILTERS } from './look'
import { loadLuts, LOGS } from './lut'
import { loadMattes, matteState } from './matte'
import { liven } from './alive'
import {
  addChapter, BLENDS, FORMATS, TIMED, TRANSITIONS, newTransition, rampJoint, addCaption, addEffect, addMedia, addText, buildCaptions, captionText, clearCaptions, closeGaps, cutSilences, detachAudio, duplicate, durationOf, find, frameSize, freeze, importMedia, joined, layout, layoutOverlays, lengthOf, moveClip, pasteLook, placeCaptions, placeOf, placeWords, putTransition, remove, setGroup, setTrack, slip, settle, split, splitAt, styleCaptions, swapMedia, tidy, toClip, toOverlay, toggleMarker, update, updateClips, usedMedia, writeCaption, newId,
  clipsEnd, roll, trim, voicesOf } from './model'
import { sourceFrom } from './speed'
import { gather, isNest, nest, ownNest, unnest } from './nest'
import { cleanTalk, dropParts, gainOf, markVoices, placePairs, slotsOf, sortClips, sortFiles, toTheBeat, whenOf } from './tasks'
import { framesAt } from './player'
import { FONTS, loadFonts, TEXT_STYLES } from './fonts'
import { brokenText, drawFrame, textBox } from './render'

export const canConnect = () => (disk?.version ?? 0) >= 3

/* ── Quién contesta: la lista de proyectos o el editor, lo que esté abierto ── */
let handlers = null
let listening = false
export function serve(next) {
  if (!canConnect()) return () => {}
  handlers = next
  if (!listening) {
    listening = true
    disk.onRequest(async ({ id, name, args }) => {
      try {
        // Al cambiar de página hay un momento sin nadie que conteste.
        for (let i = 0; !handlers && i < 150; i++) await new Promise((resolve) => setTimeout(resolve, 100))
        if (!handlers) throw new Error('Pide al usuario que abra la lista de Proyectos en Editeitor.')
        if (!Object.hasOwn(handlers, name)) throw new Error('No hay ningún proyecto abierto. Usa ver_montaje para ver la lista y abrir_proyecto.')
        await disk.answer(id, await handlers[name](args))
      } catch (e) {
        await disk.answer(id, null, e.message?.replace(/Error invoking remote method '[^']*': (Error: )?/, '') || 'Ha fallado.')
      }
    })
  }
  return () => { if (handlers === next) handlers = null }
}

/* ── Leer ── */
const r2 = (n) => Math.round(n * 100) / 100

const GUIDE = `Tiempos en segundos. Todo va por tiempo: «at» es dónde empieza en el montaje. in/out: trozo del archivo original. fin: dónde acaba.
Tipos de elementos, de abajo arriba: vídeo (clips, la pista base, puede haber huecos, que se ven negros; y capas, vídeo o imagen encima, con «track»), ajuste (filtros y capas de ajuste: cambian el color de todo lo que tienen debajo), efecto, texto, pegatina y subtítulos. El audio va aparte. Un subproyecto es un montaje entero metido en un solo elemento.
Si un clip cae sobre otro, los siguientes se corren; en las demás pistas, lo que choca pasa a la pista siguiente.
Los archivos con «exportado» son vídeos terminados que se sacaron de aquí, no material grabado.
Trabajos habituales:
- Vídeos y audios grabados aparte: {op:"sincronizar"} los casa escuchándolos y {op:"poner_parejas"} pone cada vídeo con su audio bueno en un subproyecto, sin el sonido de la cámara. Cuenta los que no hayan encajado. Desde ahí, transcribe los audios buenos, no los vídeos.
- Quitar pausas, muletillas y repeticiones: transcribe y usa {op:"limpiar_habla"}. Después lee lo que queda con {op:"leer_habla"} y quita con {op:"quitar_tramos"} lo que se repita con otras palabras o no aporte: quédate con la toma mejor dicha, casi siempre la última. Corta en frases enteras.
- Con guion: {op:"leer_guion"} lee el Word de la carpeta. Sigue su orden aunque se grabara en otro.
- Varias cámaras a la vez: {op:"multicamara"} y después {op:"camaras"} con los cortes. Cambia cada 2-5 s, siempre en un final de frase o de gesto, y enseña a quien habla.
- Tapar una cara o una matrícula: mírala con ver_fotogramas, calcula su centro y usa {op:"tapar"}. Comprueba después 6-9 fotogramas de ese tramo: si se destapa en alguno, corrígelo.
- Locución: {op:"leer_en_voz_alta"}. Escríbela como se dice, con sus comas y puntos.
- Su manera de editar: {op:"estilo_pedro"} da la guía de cómo edita él, sacada de sus propios vídeos. Es lo primero que hay que leer antes de montar, y manda sobre lo que digan estos trabajos habituales. Hay tres: vlog (gente que habla a cámara y cuenta su día), personal (viajes, resúmenes, sus vídeos) y profesional (encargos).
- Ver cómo se mueve algo: ver_fotogramas con archivo:"tramo:12-13.5" da 16 instantes seguidos del montaje. Úsalo en cada transición con miga, cada entrada y cada momento estrella: un fotograma suelto no enseña si se atasca, si se pisa con otra cosa o si no da tiempo a leerlo.
- Repasar: {op:"repasar"} mide el montaje (en «espectacular», un momento estrella es una animación, collage, pegatina, congelado con efecto, rampa, máscara, dibujo, título por detrás o efecto de imagen; un rótulo o una transición no cuentan) (duración de los planos, cortes fuera del golpe, huecos, tomas repetidas, volúmenes). Úsala antes de dar por bueno un montaje, mira también ver_fotogramas con archivo:"planos", y corrige lo que no cuadre con su guía.
- Con la forma de otro vídeo suyo, a grandes rasgos: {op:"replicar"} copia cortes, encuadres y color. Para el estilo sin copiar el montaje: analízalo y transcríbelo, mira {op:"estilo"} y sus fotogramas (9-16 tiempos, y antes y después de varios cortes): ritmo, tamaño de los planos, zooms, letra, color y sitio de los textos y subtítulos, transiciones, efectos de sonido y música. Imítalo en este.
  Copiar, replicar o imitar un vídeo es también usar SU música, aunque no lo diga: con «replicar» entra sola; si lo montas a mano, ponla primero con {op:"anadir", archivo:elVídeo, solo_sonido:true, tiempo:0} y corta con ella. No busques otra canción ni la de la carpeta, y no la recortes ni la cambies de sitio respecto a los planos. Solo si pide otra música, o ninguna, sonido:false.
Para montar desde un guion o una idea:
1. {op:"analizar"} (cuándo se grabó cada archivo, dónde está firme y nítido cada vídeo, el ritmo de cada canción y qué archivos enseñan casi lo mismo: salen juntos en «tomas_parecidas», y de cada grupo se usa uno, salvo que cuenten cosas distintas) y, si hay gente hablando o voz en off, {op:"transcribir"}; espera a que acaben para lo que dependa de ellas.
2. Mira los archivos con ver_fotogramas y archivo:"id1,id2,…" (hasta 8 a la vez, 3 fotogramas de cada uno), o archivo:"todos", "todos:2"… por páginas de 8. Para verlo todo de un vistazo, una sola imagen con una miniatura numerada de cada uno: archivo:"elegidas" y "fuera" (lo que ha dado elegir_tomas) y "planos" (cada plano del montaje, en orden).
3. Reparte el guion en planos: para lo que se dice, busca la frase en «se_dice» y corta de su inicio a su fin con 0,1-0,2 s de margen; para lo que se ilustra, usa «mejores_tramos». Varía el tamaño de plano y no repitas tomas.
4. Si hay música, ponla primero (con valores.in puedes empezarla más adelante), usa «ritmo» y haz caer los cortes en los marcadores. De cada canción, «analizar» da en «musica» el tempo, los segundos que duran 1, 2 y 4 golpes, dónde sube y baja, y cuándo deja de sonar: empieza por donde interese y guarda lo mejor de la imagen para la subida. Los planos que no hablan, con volume 0: si no, se cuela el ruido de la cámara. Con voz: duck en la música y normaliza las voces.
5. Monta, pon textos y {op:"subtitulos_de_archivos"} si se habla, y revisa con ver_fotogramas justo antes y después de cada corte.
Operaciones para «editar» (en orden):
- {op:"analizar", archivos?:[ids]}   - {op:"transcribir", archivos?:[ids], idioma?:"es"|"en"}  Sin archivos, todos los vídeos.
- {op:"subtitulos_de_archivos"}  Crea los subtítulos al momento con lo ya transcrito de los clips. No siguen a los clips: hazlo cuando el montaje esté cerrado, o repítelo si cambias los cortes.
- {op:"nuevo_subtitulo", tiempo, duracion?, texto}   Los subtítulos se mueven con «cambiar» (at, duration).
- {op:"anadir", archivo, tiempo?, posicion?, capa?, valores?}  Vídeo: al final, en «tiempo», o delante del clip nº «posicion» (0 = primero); encima si capa:true. Imagen: encima desde «tiempo» (con capa:false, en la pista base). Audio: en «tiempo». Con solo_sonido:true, de un vídeo entra solo su sonido, como una canción.
- En texto, dibujo, forma, pegatina, sonido, animacion, collage y efecto: con:idDeUnPlano (o capa o texto) hace que empiece y acabe con él, y retraso:segundos, que entre un poco después. Así no hay que calcular tiempos ni se cuela en el plano siguiente.
- {op:"texto", valores:{text, at, duration, x, y, size, color, …}, estilo?, debajo?:idDeOtroTexto o "anterior", el último que has puesto (se coloca justo debajo de él, con su sitio, su giro y sus tiempos)}  size: alto de la letra, en partes del lado corto del vídeo (0.1 es grande; 0.045, un rótulo pequeño).  estilo: ${TEXT_STYLES.map((t) => t.id).join('|')}
  Sin estilo sale en blanco con borde negro: stroke null se lo quita.
  estilo window: letras huecas con el vídeo dentro, sobre una plancha de color (window "#rrggbb"); con exit {type:"open", duration 0.5-0.9} crecen hasta dejar el plano entero. No lo uses por costumbre. Llena el ancho y elige dentro un plano con color y contraste: con cielo o suelo claros las letras parecen blancas y se pierde el truco. Haz que termine justo en la subida de la música. Va encima de un clip que siga corriendo.
- {op:"bandas", archivos:[id o {archivo, desde}, …], tiempo, duracion, entrada?:segundos entre una y otra, en?:cuántas a la vez (2-5), sonido?:false}  Con más archivos que bandas van por tandas de «duracion» segundos: cada banda cambia cuando le toca. Con entrada de 1 golpe y duracion de 4, cambian en tres golpes y descansan uno. Vídeos o fotos a la vez, apilados (en columnas si el vídeo es horizontal) hasta llenar la pantalla. Es un recurso, no una costumbre.
- {op:"ventanas", archivo, tiempo, duracion, cuantas?:2|3, desde?, entrada?:segundos entre una y otra}  Otra toma vista a trozos por 2 o 3 ventanas, sobre el clip que haya debajo, que sigue corriendo. Suyo: el plano de debajo sale solo un golpe, y en el siguiente se abren las ventanas hasta el corte. La toma de dentro, con movimiento o mucho detalle.
- {op:"colocar", planos:[{id, at?, in?, out?, hold?}, …]}  Recoloca varios planos de la pista principal de una vez, sin que importe el orden. Úsala en vez de muchos «cambiar» con at.
- {op:"cambiar", id, valores}  Con ids:[…] en vez de id, el mismo cambio a varios; ids:"clips", a todos los de la pista principal. Un valor null quita ese ajuste. Campos:
  · clips: at, in, out, hold (solo congelados y fotos: segundos), zoom 0.02-10, x e y (cuánto se aparta del centro, en partes del fotograma), fit "cover"|"contain"|"blur", transition {type, duration, dir?, amount? 0.3-2} (solo si va pegado al anterior)
  · capas: at, duration (imagen) o in/out (vídeo), x e y 0..1 (centro), size 0.02-16 (ancho respecto al fotograma), track (0 = la de abajo)
  · clips y capas: angle (grados), opacity 0-1, flip, turn 0|90|180|270, color, filter, lut, chroma {color "#rrggbb", range 0-0.5, soft 0-0.4}
  · clips y capas: round 0-0.5 (esquinas; 0.5 en un cuadrado es un círculo), border {color, width 0.001-0.1}, shade 0-1 (sombra), grade {wheels:{low|mid|high:[x, y, luz]}, curves:{m|r|g|b:[[entrada, salida], …] de 0 a 1}, hues:{red|orange|yellow|green|cyan|blue|purple|pink:[tono, saturación, luz]}} (de -1 a 1; ruedas: x 1 es rojo, 120° verde, 240° azul). También en adjust
  · textos: text, at, duration, x e y 0..1, size 0.02-1.5, color, font, bold, italic, align "left"|"center"|"right", stroke {color, width 0-0.4}, box {color, opacity}, shadow {color, blur 0-0.8}, spacing, line, angle, opacity, window "#rrggbb", gradient "#rrggbb" (segundo color), bend -1..1 (en curva)
  · clips y capas, máscara (solo se ve lo de dentro; va pegada al elemento y medida en su caja, 0-1): mask ${MASKS.map((m) => m.id).filter((m) => m !== 'free').join('|')} (side: todo lo que hay a un lado de una línea; band: una franja), maskX, maskY (centro), maskSize (ancho), maskTall (alto partido por ancho), maskAngle, maskSoft 0-1 (borde difuminado), maskRound 0-0.5, maskInvert. Con «claves» se mueve o crece: para descubrir un plano sobre otro, ponlo encima con mask side, maskAngle -90 y claves de maskX de 1.02 a -0.02 en 0,36 s
  · clips, capas y textos: enter y exit {type, duration}, con type ${ANIMATIONS.map((a) => a.id).join('|')} (solo en textos: ${ANIMATIONS.filter((a) => a.text).map((a) => a.id).join(', ')}). slam: cae de golpe y en seco, como un sello; 0,12-0,2 s, para lo que dura poco o entra en un golpe. Títulos de cine: rise (cada línea sube desde detrás de su base), words, letters o focusing, entre 0,8 y 1,2 s; para un rótulo discreto, settle o focus
  · clips y capas de vídeo: stable 'low'|'mid'|'high' (quita el temblor; usa 'mid' si «temblor» pasa de 1), smooth 'mix'|'flow' (cámara lenta fluida; úsalo con speed menor que 1), cutout true (deja solo a las personas)
  · con sonido (clips, capas de vídeo, audio): studio 0-1 (voz de estudio: más clara y pareja; 0.6 va bien), eq {low, mid, high} en dB de -12 a 12, volume 0-2, fadeIn, fade (salida), denoise (quita ruido), speed 0.1-10 o curve [[segundo del original, velocidad], …], pitch (true: el tono cambia con la velocidad). Audio: además duck (baja cuando se habla; necesita subtítulos)
  · clips y capas: reverse true (marcha atrás), crop {l,t,r,b} (partes 0-0.9 que se quitan de cada lado). Solo capas: blend ${BLENDS.slice(1).map(([id]) => id).join('|')}
  · clips, capas y textos: loop {type ${LOOPS.map((l) => l.id).join('|')}, speed 0.2-3} (animación continua; en fotos y planos fijos dan vida kenburns, panleft, panright, closer o handheld, con speed entre 0.3 y 1), ease true (claves suaves). Textos: behind true (detrás de las personas del clip; si el clip tiene un recorte de precisión hecho con «color», detrás de lo recortado, sea lo que sea: así unos esquís o una mano pasan por delante de un título, también si es window)
  · clips, capas, textos y dibujos: stop 2-15 (stop motion: avanza a saltos, tantos por segundo, y cada paso queda un poco movido; 8 es lo normal, 12 apenas se nota, 5 muy marcado)
  · clips y capas con algo recortado (cutout, recorte, máscara o PNG): edge {color, width 0.004-0.02, rough?:true (cortado a tijera)}, contorno de pegatina; con shade tiene sombra
  · clips, capas y textos: trail 0-1 (desenfoque de movimiento mientras se mueven; 0.4-0.6 en títulos y fotos que entran deprisa o crecen de golpe)
  · efectos: si type es zone (zona tapada): x, y, size, tall, angle, shape, look, amount, fill. Los demás: type, at, duration, amount 0-1, speed 0.2-3; si type es adjust: color, filter, lut
- {op:"filtro", filtro, tiempo, duracion, intensidad?}  Un filtro como elemento, sobre todo lo de abajo. filtro: ${FILTERS.map((f) => f.id).join('|')}
- {op:"golpear", id, cuando:"fuertes"|"tresillo"|"pulso"|"compas"|[segundos del montaje], efecto:"crecer"|"latido"|"sacudida", fuerza?, quitar?}  Mueve un texto, una foto, una capa o un clip justo en los golpes de la canción: crecer (un escalón que se queda, 1.2), latido (crece y vuelve, 1.07-1.15) o sacudida (grados, 4). Pon antes la música.
- {op:"efecto", tipo, tiempo, duracion?, valores?}  Sobre todo lo de abajo. tipo: ${EFFECTS.map((e) => e.id).join('|')}, o adjust (capa de ajuste con color, filter, lut). Cortos y en los golpes. Para que sea solo de un clip o una capa y vaya con él (blanco y negro, un visor de cámara, cómic…), «cambiar» con fx [{type, amount?, speed?, inks?}] (hasta 6; [] los quita). duotone, poster y engraving admiten inks: de 2 a 4 colores "#rrggbb", de oscuro a claro; ponles los de tu paleta.
- {op:"encuadrar", id}  Mueve el encuadre de un clip horizontal para que las personas queden en el centro. Úsalo en vídeo vertical.
- {op:"dividir_escenas", id}  Corta en cada cambio de plano.   - {op:"color_auto", id}  Corrige la exposición y el blanco.
- {op:"claves", id, ajuste, puntos:[[segundo del montaje, valor], …]}  Fotogramas clave: el valor va de uno a otro. ajuste: zoom, size, x, y, angle, opacity, volume o los de máscara. Sin puntos, los quita.
- {op:"animacion", nombre, duracion, codigo, tiempo?, capa?, transparente?, letras?:[…], fps?, ancho?, alto?, sustituye?:idArchivo, cambios?:[[trozo de código de ahora, trozo nuevo], …] (con sustituye, para retocarla sin volver a mandar el código entero)}  Crea un vídeo dibujado por ti y lo pone en el montaje. Úsala siempre que pidan una animación, un dibujo, una ilustración, un gráfico o un título animado complejo: nunca los imites juntando textos o emojis. Explicación completa: {op:"guia_animacion"}.
- {op:"leer_animacion", archivo}  Devuelve el código de una animación, para cambiarla y volver a crearla con «sustituye».
Estas se hacen de una en una, en su orden, y pueden ir en la misma petición que las demás. Algunas tardan: si dicen «en_marcha», siguen solas y lo que venía detrás queda pendiente:
- {op:"multicamara", videos:[ids], audios?:[ids], tiempo?}  Pone en hora las cámaras y crea un clip que puede cambiar de una a otra.   - {op:"replicar", archivo:idDelVídeoQueImitar, tomas?:[ids], sonido?:true (su música; déjalo así salvo que pida otra), color?:true}
- {op:"tapar", tiempo, duracion, x, y (centro, 0-1), size (ancho, 0-1), alto? (alto/ancho), forma?:"oval"|"box", modo?:"blur"|"pixel"|"solid", seguir?:true}  «tiempo»: cuando x e y son exactos y se ve bien. Con id, vuelve a seguir una que ya está.
- {op:"pegar", id, tiempo, x, y, size?:0.12, alto?:1, crecer?:false}  Un texto, un dibujo, una pegatina o una capa se mueve con lo que hay en (x, y) en «tiempo»: un nombre que va con alguien, una flecha pegada a un coche. Ponlo antes en su sitio. Elige algo con contraste. Dura lo que dure el elemento.
- {op:"lupa", tiempo, duracion, x, y, size?:0.35, aumento?:0.4 (0-1), forma?:"oval"|"box", color?:"#ffffff", seguir?:false}  Amplía un detalle.
- {op:"tapar_palabras", palabras?:["…"], tramos?:[{id, inicio, fin}] (segundos del original), como?:"pitido"|"silencio"}  Tacos, nombres o datos que no se deban oír. Con «palabras», todas las veces que se digan.
- {op:"corto", desde, hasta, nombre, formato?:"9:16"}  Saca un trozo del montaje a un proyecto nuevo, encuadrado en las personas y con sus subtítulos. El de partida no cambia. De un vídeo largo, elige trozos de 15 a 60 s que se entiendan solos y empiecen con algo que enganche: lee antes {op:"leer_habla"}.
- {op:"seguir_mascara", id, tiempo}  La máscara de ese elemento sigue lo que tiene dentro en «tiempo».
- {op:"recortar", id, tiempo?, puntos?:[[x, y, 1|0], …], recuadro?:[x1, y1, x2, y2], parte?:false, corregir?:false, color?:{color, filter, lut, grade}, fondo?:{color, filter, lut, grade}}  Recorte de precisión de una persona u objeto en todo el clip, con pelo y dedos. Vale para clips de vídeo, capas y fotos. En vídeo tarda (minutos por cada pocos segundos): corta antes el clip a lo que se ve; una foto es casi al momento. x e y, de 0 a 1 sobre el fotograma del montaje en «tiempo» (mira antes con ver_fotogramas): 1 = esto sí, 0 = esto no. Sin puntos ni recuadro: todas las personas; con varias, un recuadro alrededor de la que toque es lo más seguro. parte:true coge solo la parte que hay bajo el punto.
  Con «color» (lo recortado) o «fondo» se queda el clip entero y cada uno lleva su color: así se ilumina a una persona y se apaga el fondo. Sin ellos, se quita el fondo. Para pasar un título por detrás de algo (behind) sin quitar el fondo, color:{}. Después se retoca con «cambiar»: person {color, filter, lut, grade} es lo recortado; color, filter, lut y grade del clip, el fondo; matte null quita el recorte. No es para todos los planos: úsalo cuando la persona se pierda en el fondo o haya que destacarla, y sin que se note (brightness de 0,1 a 0,25 en ella y de -0,1 a -0,3 detrás).

- {op:"presentar", tiempo, segundos?:1.2, recuadro?:[x1, y1, x2, y2] (si hay varias personas), borde?:"#rrggbb", fondo?:[efectos como en fx; de fábrica, duotone], stop?:8}  Congela el gesto de ese segundo sin mover nada de lo de detrás, recorta a la persona como pegatina en stop motion y cambia el aspecto del fondo. Pon tú el rótulo y el sonido. Perfecto para presentar a cada uno o rematar una acción.
- {op:"mezclar", destaca?:3.5, ids?}  Pone cada efecto de sonido al volumen justo sobre la canción en ese momento. Pásalo una vez, al final, con todo el sonido puesto; los momentos estrella, otra vez con sus ids y destaca 6.
- {op:"escuchar"}  Mide la mezcla, porque no puedes oírla: volumen general y por segundo, y cuánto destaca cada efecto.
- {op:"profundidad", id (de una foto), fuerza?:1, pegatina?:false, recuadro?:[x1, y1, x2, y2]}  Recorta a la persona de la foto y la acerca más deprisa que el fondo, que queda algo desenfocado: la foto parece tener relieve. Con pegatina, contorno blanco y sombra. En fotos con alguien claro delante; una o dos seguidas impresionan, diez cansan.
- {op:"leer_en_voz_alta", texto, voz?:"${VOICES.map((v) => v.id).join('"|"')}", velocidad?:0.7-1.5, idioma?:"es", tiempo?, subtitulos?:false}
- {op:"sincronizar", videos?:[ids], audios?:[ids]}  - {op:"leer_guion", archivo?}  - {op:"leer_habla", id (de un clip o de un archivo, sin ponerlo en el montaje), palabras?:true}  - {op:"estilo", archivo}
- {op:"estilo_pedro", estilo?:"vlog"|"personal"|"profesional"|"espectacular"}  Con «estilo», además lo deja elegido para el proyecto.   - {op:"repasar"}   - {op:"aprender", estilo, lecciones:[{texto, id?}]}  Apunta gustos suyos vistos en sus retoques; con «id», refuerza uno ya apuntado.
- {op:"stock", buscar, tipo?:"video"|"foto", formato?:"vertical"|"horizontal"|"cualquiera", pagina?}  Busca tomas libres de derechos en Pexels y Pixabay. En inglés, con 2-4 palabras concretas: qué se ve, cómo y con qué luz ("rain window night", "old map close up", "paper texture white"). Míralas numeradas con ver_fotogramas y archivo:"stock" antes de elegir.
- {op:"traer_stock", ids}  Las baja a la carpeta y da sus «archivo». Después, «anadir» como cualquier otra.
  Cuándo: para lo que se dice o se cuenta y no está grabado (una idea, un dato, un sitio general, el paso del tiempo), para texturas y capas (papel, polvo, humo, lluvia, destellos sobre negro con blend "screen"), y para planos de situación. Nunca para hacer pasar por suyo lo que no vivió: nada de otra gente como si fueran ellos ni de otro sitio con el nombre del suyo; si es un viaje o un recuerdo, lo suyo primero, y de stock solo texturas o algo claramente ilustrativo. Cuando la búsqueda da algo, compara al menos dos búsquedas distintas y coge la toma con una sola acción clara, que no parezca de anuncio (ni sonrisas a cámara ni oficinas). De 1,5 a 3 s, sin su sonido, con el color casado con los planos de al lado (color_a_todos o la misma lut, y un poco de grain). Si falta la clave, sigue sin stock y dile al terminar que puede conectarlo en Medios, «Stock». Al acabar, di qué planos son de archivo.
- {op:"galeria", tipo:"efectos"|"musica", buscar?, grupo?}  Sonidos libres de derechos.   - {op:"sonido", galeria:"…", tiempo, volumen?, duracion?}  Pone uno en el montaje. Efectos: a 0.3-0.6 y en el punto exacto de lo que acompañan. Música con voz: a 0.15-0.3 y con duck.
- {op:"ver_carpeta", ruta?}  Lo que hay en las carpetas a las que el usuario ha dado permiso; sin ruta, cuáles son.   - {op:"traer", rutas:[…]}  Añade esos archivos al proyecto.   - {op:"carpeta_medios", nombre, archivos:[ids]}  Ordena los archivos del panel en una carpeta.
- {op:"captura", tiempo}  Guarda un fotograma como foto.   - {op:"exportar", nombre?, lado?:1080, fps?, codec?:"hevc"|"h264", formato?:"mp4"|"mov", desde?, hasta?}  Solo si lo piden.   - {op:"deshacer"|"rehacer", veces?} (un paso es una petición entera)   - {op:"renombrar_proyecto"|"crear_proyecto", nombre}
- {op:"golpes", desde?, hasta?}  Los golpes de la canción en segundos del montaje: sube y baja (dónde la canción gana o pierde fuerza), fuertes (con su fuerza; el bombo y el bajo entran de repente: son los que se notan), pulso, compas y tresillo (0, 3/4 y 1 1/2 de pulso desde un golpe fuerte, a contratiempo). Úsalos para algo más que cortar.
- {op:"normalizar", id}  Iguala el volumen a lo normal en redes.
- {op:"ritmo", id, cada?}  Pone un marcador en cada golpe de la música (o cada 2, 4…, contando desde el primero de un compás; 0.5: también los medios).
- {op:"poner_parejas", videos?:[ids], orden?:"fecha"|"nombre"|"dado", tiempo?}  Cada vídeo con su audio, en un subproyecto que dura lo mismo que el vídeo. Si el vídeo ya estaba en el montaje, se cambia ahí mismo con sus cortes.
- {op:"ordenar", por:"fecha"|"nombre"}  Pone los clips por orden de grabación, seguidos.
- {op:"limpiar_habla", ids?, silencio?:0.5, muletillas?:true, repeticiones?:true, mas?:["en plan"], acercar?:1.08}  Quita las pausas más largas que «silencio» (menos al principio y al final), muletillas y palabras o frases dichas dos veces seguidas. «mas»: otras muletillas que quitar siempre. «acercar»: zoom en un trozo de cada dos; no lo uses salvo que lo pida su guía. Mira «resultado».
- {op:"quitar_tramos", id, tramos:[[inicio, fin], …]}  En segundos del original.
- {op:"elegir_tomas", cuantas?, incluir?:[ids], excluir?:[ids], fotos?:false}  No toca el montaje. Una toma de cada momento, en orden de grabación, sin repetidas ni giradas, y por qué se quedan fuera las demás. En sus propios vídeos acierta más de 9 de cada 10 momentos que él usó: empieza por ella y mira después «elegidas» y «fuera» con ver_fotogramas: el programa no sabe qué se ve. Cambia las que apunten al suelo, a la ropa o a nada, y mete la acción que se haya quedado fuera (excluir e incluir).
- {op:"montar_golpes", planos:[{archivo, desde (segundo de la toma), golpes (0.5, 1, 2, 4…), valores?:{zoom, speed, color, …}}, …], tiempo?:segundo en que empieza, capa?:false}  Tu escaleta tal cual: tú dices qué trozo y cuántos golpes dura cada plano, y el editor calcula los segundos, encadena los planos en los golpes y te devuelve dónde ha quedado cada uno. Es la mejor manera de montar cuando ya sabes el orden. No hagas esas cuentas a mano.
- {op:"montar_ritmo", musica:idDelAudio, archivos:"elegir" (las de elegir_tomas, tantas como quepan, cada una desde su principio; admite incluir, excluir y fotos) o [ids de vídeos y fotos, o {archivo, tramos:[[inicio, fin]]}], cada?:2 (o [[segundo del montaje, golpes], …] para cambiar de ritmo donde la canción sube), desde?, hasta?, capa?:false, sonido?:false, orden?:"dado"|"fecha"|"al_reves" (de lo último a lo primero)|"nombre"}  Llena la música con esas tomas, cada una de «cada» golpes, desde sus mejores tramos. Los cortes caen en el primer golpe del compás. Van en el orden de la lista: para varios trozos seguidos del mismo archivo, repítelo. Con capa:true van por encima, como recursos.
  golpes:true parte además uno de cada cinco planos como hace él (ver partir_en_golpes) y dice dónde.
- {op:"mover_fotos", ids?, fuerza?:1}  A cada foto quieta, un movimiento de cámara distinto del de la anterior. Sin ids, a todas las que no se mueven. Una foto quieta en un vídeo parece un fallo: hazlo siempre que haya fotos.
- {op:"collage", archivos:[ids de fotos o vídeos, 4-14; el último cae en el centro, más grande], tiempo, cada (segundos entre una y otra: 1 golpe o medio), hasta (segundo en que acaba), aspecto?:"polaroid"|"papel" (con stop motion)|"limpio", papel?:"#rrggbb" (una hoja de papel de ese color debajo), destacar?:true}  Caen de una en una, torcidas, hasta llenar la pantalla.
- {op:"partir_en_golpes", id, veces?:2|3|4}  La misma toma en trozos iguales y seguidos, y cada uno salta unos segundos adelante: es su manera de marcar un golpe sin cambiar de escena. Para acciones que avanzan (alguien que anda, escala, cocina, baila), no para una vista quieta. Lo normal es 2; 4, en una subida.
- {op:"transiciones", tipo, duracion?, ids?, direccion?, intensidad?}  En todas las uniones o en las de esos clips; sin tipo, las quita.   - {op:"cambiar_archivo", id, archivo}
- {op:"camaras", id, cortes:[[segundo, cámara], …]}  En un clip multicámara: desde cada segundo del montaje, esa cámara.
- {op:"duplicar", id}   - {op:"agrupar"|"desagrupar", ids}   - {op:"copiar_aspecto", de:id, a:[ids]}
- {op:"forma", forma, contorno?:true, valores?:{at, duration, x, y, size (ancho), tall (alto partido por ancho), color, gradient, stroke {color, width 0.002-0.08}, shadow, round 0-0.5 (esquinas de rect), angle, opacity, …}}  forma: ${SHAPES.map((s) => s.id).join('|')}. ring (rodear), under (subrayar), wave, curl (flecha curva) y corners son trazos para señalar algo: su color va en stroke. Con enter {type:"type"} se dibujan solas.
- {op:"estilo_dibujos", estilo:"${LOOKS.map((l) => l.id).join('"|"')}", colores?:{main, ink (oscuro), paper (claro), accent}, letra?}  Cómo son todos los dibujos de este vídeo. Elígelo antes del primero, según el tema, y que no se parezca al de los últimos vídeos («dibujos» de ver_montaje los dice).
- {op:"dibujo", dibujo?, piezas?, nombre?, valores?:{at, duration, x, y, size (ancho), tall, text, angle, inks (colores solo suyos), …}}  Dibujo animado con fondo transparente, sin gastar en código. Entra y sale solo. En un margen, size 0.2-0.26; de 0.4 en adelante si es lo que hay que mirar.
  Lo normal es inventarlo para lo que se cuenta en ese momento, con piezas en un lienzo de 100 de ancho y 100 × tall de alto, de atrás adelante: {ruta:"trazado SVG"} o {circulo:[x, y, r]} o {texto, pos:[x, y], letra:16, usar?:true (se puede reescribir)}; color "main"|"ink"|"paper"|"accent"|"#hex", trazo (grosor: si es solo línea), trazar:segundos (se dibuja sola), espera (s), vel, eje:[x, y] y mover: ${MOVES.join(', ')} (cruza: de izquierda a derecha; llega: entra por el lado más cercano y se queda). De 4 a 15 piezas grandes y claras; el borde y el temblor los pone el estilo. Mira cómo queda.
  Ya hechos, para lo de siempre: ${DOODLES.map((d) => (d.hint ? `${d.id} (text)` : d.id)).join(', ')}.
- {op:"pegatina", emoji, valores?:{at, duration, x, y, size, …}}
- {op:"pista", lista:"clips"|"overlays"|"texts"|"captions"|"effects"|"audio", numero?, oculta?, muda?, bloqueada?, volumen?:0-2}
- {op:"igualar_color", de:id, a:[ids]}  Copia el color de un clip a otros, para que casen planos de cámaras o luces distintas.   - {op:"deslizar", id, segundos}  Cambia qué trozo del original se ve, sin mover el clip ni su duración.
- {op:"subproyecto", ids:[…], nombre?}  Mete esos elementos en un subproyecto: un solo elemento que se puede mover, animar, acelerar y recortar entero.   - {op:"deshacer_subproyecto", id}  Los deja sueltos otra vez.
- {op:"borrar", id}  Deja el hueco.   - {op:"cerrar_huecos"}  Junta los clips.
- {op:"mover_corte", id, segundos}  Mueve el corte entre ese clip y el anterior (negativo: antes) sin mover lo demás.
- {op:"cortar", tiempo, id?}  Sin id corta el clip que hay ahí.
- {op:"mover", id, posicion}  Cambia el orden de un clip y los deja todos seguidos.
- {op:"congelar", tiempo, segundos?, dentro?:true (ocupa el sitio de lo que seguía y nada se mueve: con música, siempre)}   - {op:"quitar_silencios", id}   - {op:"separar_audio", id}
- {op:"poner_encima", id} / {op:"pasar_a_clip", id}
- {op:"color_a_todos", valores:{color, filter, lut}}
- {op:"marcador", tiempo, id?}  Pone o quita un marcador en la línea de tiempo o en un elemento.
- {op:"proyecto", valores:{format, fps, short, background "#rrggbb"}}  format: ${Object.keys(FORMATS).join('|')}. short: lado corto al exportar (480-2160).
- {op:"subtitulo", id, texto}  Corrige; con texto vacío lo borra.   - {op:"borrar_subtitulos"}  Los quita todos.
- {op:"capitulo", antes_de:idDelClip, texto, hora?, negro?:2.5, sigue?:2, valores?}  Un capítulo como los de sus vlogs: negro, rótulo enorme (y la hora debajo) que sigue unos segundos sobre el plano que viene. Corre todo lo que va después. Una música con duck sube sola en el negro.
- {op:"estilo_subtitulos", valores:{style "outline"|"box"|"plain", size 0.03-0.15, y 0-1, highlight true|"box", font, color, accent (palabra que suena), back (borde o caja), upper, bare (sin puntos, comas ni exclamaciones), only (palabra a palabra)}}
color: {${ADJUST.map((a) => a.id).join(', ')}} de -1 a 1. filter: {id: ${FILTERS.map((f) => f.id).join('|')}, amount 0-1}. lut: {id: ${LOGS.map((l) => l.id).join('|')} o el id de un archivo lut, amount 0-1}.
transition: el corte no se mueve, los dos planos se alargan por debajo lo que dure; solo si a una toma no le queda material se adelanta un poco lo de detrás. En planos de menos de 0,6 s, 0,2 s como mucho.
transition.type, por familias: ${[...new Set(TRANSITIONS.slice(1).map((t) => t.group))].map((g) => `${g}: ${TRANSITIONS.filter((t) => t.group === g).map((t) => (t.dirs ? `${t.id} (dir ${t.dirs.join('|')})` : t.id)).join(', ')}`).join('. ')}.
  Cuántas poner lo dice la guía de su estilo. Cada una con su motivo, y no más de dos o tres tipos por vídeo. pan, push y roll unen dos planos con movimiento (dir es hacia dónde se va la imagen: si la cámara se mueve a la derecha, left; 0,4-0,6 s, mejor con un golpe de la música). morph tapa un corte dentro de la misma toma de alguien hablando (0,2-0,4 s). dissolve, luma y defocus: paso de tiempo o recuerdo (0,8-1,5 s). leak, filmburn, flash y slip: aire de película, viajes y conciertos. sweep, ink, glass y melt: piezas de marca.
- {op:"sonar_transiciones", ids?, quitar?}  Pone a cada transición un sonido a su medida (whoosh, golpe, película…), a volumen 0,4-0,55. Hazlo al final, con los cortes ya fijos; si hay alguien hablando encima, bájalo a 0,3 con «cambiar».
- {op:"rampa", id, velocidad? 2-10}  Rampa de velocidad en el corte con el plano anterior: acelera al acabar uno y frena al empezar el otro. Muy de viajes y deporte; combina con pan o push cortos. Acorta un poco los dos planos.
Letras: ${FONTS.join(', ')}. Solo traen alfabeto latino: en cirílico, griego u otros, dibuja la palabra en una animación.
«editar» contesta solo con lo que ha cambiado: nuevos (enteros), cambiados (lo distinto; null es que se ha quitado), corridos (del primero al último de un tramo se han movido esos segundos) y quitados. Lo demás sigue como lo viste; no hace falta volver a pedir ver_montaje. Los subtítulos van como «id inicio-fin texto». Lo que está como viene de fábrica (volume 1, zoom 1, x e y 0, speed 1) no se dice.
Cortar, congelar y quitar silencios crean elementos con ids nuevos: míralos en la respuesta antes de cambiarlos.
En vídeo vertical deja libre el 15 % de arriba y el 20 % de abajo, que las redes tapan con sus botones.`

/** Lo que está como viene de fábrica no se cuenta: ocupa y no dice nada. */
const USUAL = { volume: 1, zoom: 1, x: 0, y: 0, speed: 1 }
const slim = (values, centered = false) => Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== undefined && !(USUAL[k] === v && !(centered && (k === 'x' || k === 'y')))))
/** El montaje, resumido. `files`: archivos disponibles [{ id, kind, file }]. */
export function describe(project, name, files) {
  const title = (item) => project.media[item.media]?.name
  const rest = ({ id, media, matte, maskStrokes, maskBase, brush, ...values }) => ({ id, archivo: title({ media }), ...values, ...((maskStrokes?.length || brush) && { pintado_a_mano: true }), ...(matte && { recorte: { ready: 'listo', missing: 'hay que repetirlo' }[matteState({ matte })] ?? 'sin abrir' }) })   // eslint-disable-line no-unused-vars
  const known = new Map(files.map((f) => [f.id, { id: f.id, nombre: f.file.name, tipo: f.kind, ...(isMade(f.file) && { exportado: true }) }]))
  for (const [id, m] of Object.entries(project.media)) if (m.kind !== 'nest') known.set(id, { id, nombre: m.name, tipo: m.kind, ...(m.duration && { duracion: r2(m.duration) }), ...(m.width && { tamano: `${m.width}×${m.height}` }), importado: true, ...(m.code && { animacion: true }) })
  return {
    proyecto: { nombre: name, formato: project.format, fps: project.fps ?? 30, duracion: r2(durationOf(project)) },
    clips: layout(project).map(({ clip, end }) => ({ fin: r2(end), ...slim(rest(clip)), ...(project.media[clip.media]?.angle && { camara: project.media[clip.media].angle.n, camaras: anglesOf(project, clip).map((a) => `${a.n}: ${a.name}`) }) })),
    capas: project.overlays.map((o) => ({ fin: r2(o.at + lengthOf(o)), ...slim(rest(o), true) })),
    audio: project.audio.map((a) => ({ fin: r2(a.at + lengthOf(a)), ...slim(rest(a)) })),
    textos: project.texts.map(({ parts, ...t }) => (parts ? { ...t, piezas: parts.length } : t)),
    ...(project.drawing && { estilo_dibujos: project.drawing }),
    efectos: project.effects.map(({ keys, ...e }) => ({ ...e, ...(keys && { sigue: true }) })),
    marcadores: project.markers,
    ...(Object.values(project.tracks ?? {}).some((t) => t && Object.values(t).some(Boolean)) && { pistas: project.tracks }),
    subtitulos: project.captions.length ? { ...project.captionStyle, items: project.captions.map((c) => `${c.id} ${r2(c.at)}-${r2(c.at + c.duration)} ${captionText(c)}`) } : null,
    archivos: [...known.values()],
  }
}
export const guide = () => GUIDE

const LISTS = { clips: 'clips', capas: 'overlays', audio: 'audio', textos: 'texts', efectos: 'effects' }
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b)
/**
 * Lo que ha cambiado de un montaje a otro, para contestar sin repetirlo todo: de cada lista, lo nuevo entero, de lo cambiado solo lo que es distinto,
 * lo que únicamente se ha corrido en el tiempo, por tramos, y los ids de lo quitado.
 */
export function difference(before, after, name) {
  const [old, now] = [describe(before, name, []), describe(after, name, [])]
  const out = { duracion: now.proyecto.duracion }
  for (const [list, key] of Object.entries(LISTS)) {
    if (before[key] === after[key] && (list !== 'clips' || before.media === after.media)) continue
    const known = new Map(old[list].map((item) => [item.id, item]))
    const [fresh, changed, shifted] = [[], [], []]
    for (const item of now[list]) {
      const was = known.get(item.id)
      known.delete(item.id)
      if (!was) { fresh.push(item); continue }
      const values = Object.fromEntries([...new Set([...Object.keys(was), ...Object.keys(item)])].filter((k) => !same(was[k], item[k])).map((k) => [k, item[k] ?? null]))
      const names = Object.keys(values)
      if (!names.length) continue
      const by = r2(item.at - was.at)
      if (names.every((k) => k === 'at' || k === 'fin') && Math.abs(item.fin - was.fin - by) < 0.015) {
        const last = shifted.at(-1)
        if (last && Math.abs(last.segundos - by) < 0.015) { last.hasta = item.id; last.cuantos++ } else shifted.push({ desde: item.id, hasta: item.id, cuantos: 1, segundos: by })
      } else changed.push({ id: item.id, ...values, at: item.at, fin: item.fin })
    }
    const part = { ...(fresh.length && { nuevos: fresh }), ...(changed.length && { cambiados: changed }), ...(shifted.length && { corridos: shifted }), ...(known.size && { quitados: [...known.keys()] }) }
    if (Object.keys(part).length) out[list] = part
  }
  if (!same(old.subtitulos, now.subtitulos)) {
    const { items = [], ...style } = now.subtitulos ?? {}
    const { items: past = [], ...look } = old.subtitulos ?? {}
    const seen = new Set(past)
    const fresh = items.filter((i) => !seen.has(i))
    out.subtitulos = { total: items.length, ...(!same(style, look) && style), ...(fresh.length && (fresh.length <= 60 ? { nuevos_o_cambiados: fresh } : { nota: `${fresh.length} nuevos o cambiados: míralos con ver_montaje` })) }
  }
  for (const key of ['marcadores', 'pistas', 'estilo_dibujos']) if (!same(old[key], now[key])) out[key] = now[key] ?? null
  if (!same(before.format, after.format) || before.fps !== after.fps) out.proyecto = now.proyecto
  return out
}
export const ANIMATION_GUIDE = `«codigo» es JavaScript que define function dibujar(ctx, t): pinta en un lienzo 2D el fotograma del segundo t (de 0 a duracion). Tienes las constantes ancho, alto y duracion, y u con ayudas: u.clamp, u.lerp, u.ease.{in,out,inOut,back,elastic,bounce}, u.tramo(t, desde, hasta, curva) (avance 0-1), u.random(semilla) (devuelve un generador), y u.svg(texto) (promesa de una imagen). Si defines async function preparar(), se espera antes de empezar: ahí van u.svg y lo que cueste calcular.
Reglas:
- El fotograma depende solo de t: nada de Math.random, Date, setTimeout ni acumular estado entre llamadas. No hay red ni archivos.
- Trabaja en proporción a ancho y alto. ctx llega limpio en cada fotograma. Usa Path2D con trazados SVG, ctx.save/restore, degradados, sombras y ctx.filter.
- Calidad de estudio: piensa antes la escena (qué se ve, desde dónde, de dónde viene la luz, 3-5 colores) y dibuja formas reconocibles con curvas, volumen (luz, sombra, sombra de contacto), detalles y profundidad (fondo, medio y primer plano). Una mano tiene palma, muñeca y cinco dedos con sus falanges, uñas y pulgar en ángulo; hazla con una función que reciba la flexión de cada dedo.
- Nada se queda parado: todo lo importante ha salido antes de la mitad, y de ahí al final sigue pasando algo (la cámara avanza, el avión llega, algo se escribe, el papel respira). Más de medio segundo con la imagen congelada parece un fallo. Las letras y las etiquetas no se pisan ni se salen: deja un 6 % de margen y compruébalo.
- Movimiento creíble: anticipación, arcos, desfase entre partes, entradas y salidas suaves, y algo vivo siempre (respiración, cámara lenta, partículas). Lo que se toca responde: si un dedo baja, su tecla se hunde a la vez.
- Vídeo entero: fondo completo. Para ponerla encima de un vídeo: transparente:true y capa:true.
- Después de crearla, mírala con ver_fotogramas y archivo:"idArchivo" con unos 9 tiempos. Corrige lo que no se reconozca o se vea pobre con «sustituye» y vuelve a mirar: al menos una pasada de mejora.
Duración 0.5-60 s. letras: nombres de la lista «Letras»; dentro se usan con ctx.font = "700 80px Anton".`

const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`

/** Hoja con varios fotogramas y su segundo: { image (JPEG en base64), tiempos }. Sin `file`, los del montaje. */
async function sourceOf(project, file) {
  let total = durationOf(project)
  let source = null
  if (file) {
    const image = file.kind === 'image' && (await picture(file.id))
    if (image) source = { still: true, width: image.width, height: image.height, draw: async (ctx, box) => ctx.drawImage(image, ...box) }
    else {
      const video = file.kind === 'video' && (await preview(file.id, 'video'))?.video
      if (!video) throw new Error('Ese archivo no tiene imagen o no está en este ordenador.')
      total = await video.computeDuration()
      const sink = new CanvasSink(video, { poolSize: 1 })
      source = { width: video.displayWidth, height: video.displayHeight, draw: async (ctx, box, t) => { const frame = await sink.getCanvas(t); if (frame) ctx.drawImage(frame.canvas, ...box) } }
    }
  } else {
    if (!total) throw new Error('El montaje está vacío.')
    const everything = gather(project)
    await Promise.all([loadFonts(everything), loadLuts(everything), loadCutout(everything), loadMattes(everything)])
    const size = frameSize(project.format, 720)
    const canvas = new OffscreenCanvas(size.width, size.height)
    const context = canvas.getContext('2d', { alpha: false })
    const places = layout(project)
    const captions = placeCaptions(project)
    const layers = [...places, ...layoutOverlays(project)]
    source = { ...size, draw: async (ctx, box, t) => {
      drawFrame(context, size.width, size.height, project, t, await framesAt(project, layers, t), places, captions)
      ctx.drawImage(canvas, ...box)
    } }
  }
  return { ...source, total }
}

export async function encode(canvas) {
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })).arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(text)
}

/**
 * De un vistazo: una miniatura numerada de cada toma (`files`) o, sin ellos, de cada plano del montaje. Una sola imagen, la más grande que se ve entera.
 */
export async function glance(project, files, page = 1) {
  const each = 60
  const whole = files ? null : await sourceOf(project)
  const all = files ?? layout(project)
  const list = all.slice((page - 1) * each, page * each)
  if (!list.length) throw new Error('No hay nada que enseñar.')
  const [a, b] = FORMATS[project.format]
  let [columns, w, h] = [1, 0, 0]
  for (let n = 1; n <= list.length; n++) {
    const wide = Math.min(1560 / n - 4, ((1040 / Math.ceil(list.length / n) - 20) * a) / b, 300)
    if (wide > w + 0.5) [columns, w, h] = [n, wide, (wide * b) / a]
  }
  ;[w, h] = [Math.floor(w), Math.floor(h)]
  const out = new OffscreenCanvas(columns * (w + 4), Math.ceil(list.length / columns) * (h + 20))
  const ctx = out.getContext('2d', { alpha: false })
  ctx.fillStyle = '#222'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.font = '600 13px sans-serif'
  for (const [i, item] of list.entries()) {
    const [x, y] = [(i % columns) * (w + 4), Math.floor(i / columns) * (h + 20)]
    const number = (page - 1) * each + i + 1
    let label = String(number)
    if (whole) {
      const t = (item.start + item.end) / 2
      label += ` · ${clock(item.start)}`
      await whole.draw(ctx, [x, y + 18, w, h], t)
    } else {
      try {
        const source = await sourceOf(project, item)
        const from = item.kind === 'image' ? 0 : visible([[0, source.total]], (await notesOf(item.id))?.bad)[0]?.[0] ?? 0
        const k = Math.min(w / source.width, h / source.height)
        const [dw, dh] = [source.width * k, source.height * k]
        await source.draw(ctx, [x + (w - dw) / 2, y + 18 + (h - dh) / 2, dw, dh], Math.min(from + 1, source.total / 2 + from / 2))
      } catch { label += ' (no se lee)' }
    }
    ctx.fillStyle = '#fff'
    ctx.fillText(label, x + 3, y + 13, w - 4)
  }
  return { image: await encode(out), ...(all.length > each && { paginas: Math.ceil(all.length / each) }) }
}

/** Hoja con fotogramas y su segundo: { image (JPEG en base64), tiempos }. Sin `files`, los del montaje; con varios, unos pocos de cada uno. */
export async function sheet(project, times, files = []) {
  if (files.length === 1 && files[0]?.kind === 'image') times = null
  const many = files.length > 1
  const cells = []
  for (const file of files.length ? files : [null]) {
    let source
    try { source = await sourceOf(project, file) } catch (e) { if (!many) throw e; continue }
    const count = file?.kind === 'image' ? 1 : many ? 3 : 9
    const wanted = !many && times?.length ? times.slice(0, 16) : Array.from({ length: count }, (_, i) => ((i + 0.5) * source.total) / count)
    for (const t of wanted) cells.push({ source, name: many ? file.file?.name ?? project.media[file.id]?.name : '', t: Math.max(0, Math.min(Math.max(0, source.total - 0.04), Number(t) || 0)) })
  }
  if (!cells.length) throw new Error('No se ha podido leer ningún archivo.')
  const scale = (cells.length === 1 ? 900 : many ? 300 : 420) / Math.max(...cells.map((c) => Math.max(c.source.width, c.source.height) / 1))
  const fit = ({ width, height }) => { const k = many ? Math.min(300 / width, 169 / height) : scale; return [Math.round(width * k), Math.round(height * k)] }
  const [w, h] = many ? [300, 169] : fit(cells[0].source)
  const columns = many ? 6 : Math.min(cells.length, w > h ? 3 : 5)
  const out = new OffscreenCanvas(columns * (w + 6) - 6, Math.ceil(cells.length / columns) * (h + 26))
  const ctx = out.getContext('2d', { alpha: false })
  ctx.fillStyle = '#222'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.font = `600 ${many ? 13 : 16}px sans-serif`
  for (const [i, { source, name, t }] of cells.entries()) {
    const [x, y] = [(i % columns) * (w + 6), Math.floor(i / columns) * (h + 26)]
    const [dw, dh] = fit(source)
    await source.draw(ctx, [x + (w - dw) / 2, y + 22 + (h - dh) / 2, dw, dh], t)
    ctx.fillStyle = '#fff'
    ctx.fillText(source.still ? name || 'foto' : `${clock(t)} ${name}`, x + 4, y + 16, w - 8)
  }
  return { image: await encode(out), tiempos: cells.map((c) => r2(c.t)) }
}

/* ── Conocer los archivos ── */
/** Añade a la lista de archivos lo que ya se sabe de cada uno. */
export async function annotate(state) {
  const archivos = await Promise.all(state.archivos.map(async (a) => {
    const notes = await notesOf(a.id)
    if (!notes) return a
    const { duration, width, height, best, bad, shake, light, cuts, words, mics, music, when: shot } = notes
    return {
      ...a, ...(duration && { duracion: duration, ...(width && { tamano: `${width}×${height}` }) }),
      ...(music && { musica: music }), ...(music === false && { musica: 'sin un tempo claro: corta con {op:"golpes"}, en «fuertes»' }),
      ...(best && { mejores_tramos: best, temblor: shake, luz: light, ...(bad?.length && { no_se_ve: bad }), ...(cuts.length && { cambios_de_plano: cuts }) }),
      ...(words && { se_dice: phrases(words) }),
      ...(shot && { grabado: new Date(shot).toISOString().slice(0, 19) }),
      ...(mics && { su_audio: mics.map((m) => ({ archivo: m.audio, desfase: m.offset, cubre: [m.from, m.to] })) }),
    }
  }))
  const working = progress()
  const alike = await alikeGroups(archivos.filter((a) => a.tipo !== 'audio').map((a) => a.id))
  return { ...state, archivos, ...(alike.length && { tomas_parecidas: alike }), ...(working && { analizando: working }) }
}
/** Cómo va este ordenador: gráfica, códec de cada vídeo y proxies. Sirve para saber por qué algo va lento. */
let card = null // nombre de la gráfica: se mira una vez; cada lienzo de más le quita uno al visor
function cardName() {
  if (card) return card
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2')
  const info = gl?.getExtension('WEBGL_debug_renderer_info')
  card = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return card
}
export async function health(project) {
  const videos = {}
  for (const [id, m] of Object.entries(usedMedia(project))) {
    if (m.kind !== 'video') continue
    const source = await full(id, 'video').catch(() => null)
    const config = await source?.video?.getDecoderConfig()
    videos[m.name] = { codec: config?.codec ?? null, estado: statusOf(id) ?? null, ...(config && { por_grafica: (await VideoDecoder.isConfigSupported({ ...config, hardwareAcceleration: 'prefer-hardware' }).catch(() => null))?.supported ?? null }) }
    source?.input.dispose()
  }
  const machine = (disk?.version ?? 0) >= 5 ? await disk.machine().catch(() => null) : null
  return { programa: disk?.version ?? null, ...(machine && { ordenador: machine }), grafica: cardName(), vista: viewNow(), videos }
}

/** Operaciones que miran archivos y no tocan el montaje. */
/** Comprueba una petición de animación y devuelve lo que hace falta para dibujarla. */
export function animationOf(project, o) {
  const old = o.sustituye === undefined ? null : project.media[o.sustituye]
  if (o.cambios !== undefined) {
    if (!old?.code) throw new Error('«cambios» necesita «sustituye» con el id de archivo de una animación')
    if (!Array.isArray(o.cambios) || !o.cambios.length) throw new Error('«cambios» es [[trozo de ahora, trozo nuevo], …]')
    const codigo = o.cambios.reduce((code, [from, to], i) => {
      const times = typeof from === 'string' && from ? code.split(from).length - 1 : 0
      if (times !== 1) throw new Error(`«cambios» ${i + 1}: ese trozo sale ${times} veces en el código; tiene que salir una. Míralo con «leer_animacion»`)
      return code.replace(from, () => String(to))
    }, old.code)
    o = { duracion: old.duration, ...o, codigo, ...(o.transparente === undefined && { transparente: Boolean(old.alpha) }), ...(!o.letras && { letras: FONTS.filter((f) => codigo.includes(f)).slice(0, 12) }), ancho: o.ancho ?? old.width, alto: o.alto ?? old.height }
  }
  if (typeof o.codigo !== 'string' || !o.codigo.includes('dibujar') || o.codigo.length > 120000) throw new Error('falta «codigo», con la función dibujar(ctx, t)')
  if (!number(0.5, 60)(o.duracion)) throw new Error('«duracion» va de 0.5 a 60 segundos')
  if (o.sustituye !== undefined && !project.media[o.sustituye]?.code) throw new Error('«sustituye» tiene que ser el id de archivo de una animación')
  const fonts = Array.isArray(o.letras) ? o.letras.map(String) : []
  const unknown = fonts.filter((f) => !FONTS.includes(f))
  if (unknown.length) throw new Error(`no hay letra «${unknown.join('», «')}»: usa nombres de la lista «Letras»`)
  if (fonts.length > 12) throw new Error('«letras» son 12 como mucho')
  const size = frameSize(project.format, Math.min(1080, project.short ?? 1080))
  const side = (v, own) => (number(64, 3840)(v) ? Math.round(v / 2) * 2 : own)
  return { code: o.codigo, duration: o.duracion, fps: number(12, 60)(o.fps) ? o.fps : Math.min(30, project.fps ?? 30), width: side(o.ancho, size.width), height: side(o.alto, size.height), transparent: Boolean(o.transparente), fonts }
}

export const isStudy = (o) => o?.op === 'analizar' || o?.op === 'transcribir'
export async function startStudy(operations, files) {
  let count = 0
  for (const { op, archivos, idioma = 'es' } of operations) {
    const wanted = archivos === undefined ? files.filter((f) => f.kind === 'video' || (op === 'analizar' && (f.kind === 'audio' || f.kind === 'image'))) : archivos.map((id) => files.find((f) => f.id === id) ?? (() => { throw new Error(`no hay ningún archivo «${id}»`) })())
    if (op === 'analizar') await Promise.all((archivos ? wanted : files.filter((f) => f.kind === 'video' || f.kind === 'image')).map((f) => whenOf(f).catch(() => null)))
    count += await study(wanted, op === 'analizar' ? ['look'] : ['listen'], idioma === 'en' ? 'en' : 'es')
  }
  return { en_cola: count, nota: count ? 'Trabaja por detrás; cada archivo se hace una sola vez.' : 'Ya estaba hecho: está en «archivos» de ver_montaje.' }
}

/* ── Editar ── */
const number = (min, max) => (v) => Number.isFinite(v) && v >= min && v <= max
const one = (...options) => (v) => options.includes(v)
const bool = (v) => typeof v === 'boolean'
const hex = (v) => /^#[0-9a-f]{6}$/i.test(v)
const shape = (fields, needed = []) => (v) => v && typeof v === 'object' && needed.every((k) => k in v) && Object.entries(v).every(([k, x]) => Object.hasOwn(fields, k) && fields[k](x))
const time = number(0, 36000)

const COLOR = shape(Object.fromEntries(ADJUST.map((a) => [a.id, number(-1, 1)])))
const FILTER = shape({ id: one(...FILTERS.map((f) => f.id)), amount: number(0, 1) }, ['id', 'amount'])
const POSE = { trail: number(0, 1), angle: number(-360, 360), opacity: number(0, 1), enter: shape({ type: one(...ANIMATIONS.map((a) => a.id)), duration: number(0.1, 10) }, ['type', 'duration']) }
POSE.exit = POSE.enter
POSE.loop = shape({ type: one(...LOOPS.map((l) => l.id)), speed: number(0.2, 3) }, ['type'])
POSE.ease = bool
POSE.stop = number(2, 15)
const SOUND = { volume: number(0, 2), speed: number(0.1, 10), pitch: bool, denoise: bool, fadeIn: number(0, 30), fade: number(0, 30), curve: (v) => Array.isArray(v) && v.length > 1 && v.length < 50 && v.every((c) => Array.isArray(c) && time(c[0]) && number(0.1, 10)(c[1])) }
const PLACE = { ...POSE, edge: shape({ color: hex, width: number(0.001, 0.05), rough: bool }, ['color', 'width']), flip: bool, turn: one(0, 90, 180, 270), color: COLOR, filter: FILTER, lut: shape({ id: (v) => typeof v === 'string', amount: number(0, 1) }, ['id']), chroma: shape({ color: hex, range: number(0.01, 0.5), soft: number(0.01, 0.4) }, ['color', 'range', 'soft']) }
SOUND.reverse = bool
SOUND.studio = number(0, 1)
SOUND.eq = shape(Object.fromEntries(BANDS.map(([id]) => [id, number(-12, 12)])))
const trio = (v) => Array.isArray(v) && v.length === 3 && v.every(number(-1, 1))
PLACE.grade = shape({
  curves: shape(Object.fromEntries(CHANNELS.map(([id]) => [id, (v) => Array.isArray(v) && v.length > 1 && v.length < 20 && v.every((p) => Array.isArray(p) && number(0, 1)(p[0]) && number(0, 1)(p[1]))]))),
  wheels: shape(Object.fromEntries(WHEELS.map(([id]) => [id, trio]))), hues: shape(Object.fromEntries(HUES.map(({ id }) => [id, trio]))),
})
Object.assign(PLACE, { mask: one(...MASKS.map((m) => m.id).filter((m) => m !== 'free')), maskX: number(-1, 2), maskY: number(-1, 2), maskSize: number(0, 3), maskTall: number(0.02, 40), maskAngle: number(-360, 360), maskSoft: number(0, 1), maskRound: number(0, 0.5), maskInvert: bool })
Object.assign(PLACE, { round: number(0, 0.5), shade: number(0, 1), border: shape({ color: hex, width: number(0.001, 0.1) }, ['color', 'width']) })
PLACE.person = shape({ color: COLOR, filter: FILTER, lut: PLACE.lut, grade: PLACE.grade })
const INKS = (v) => Array.isArray(v) && v.length > 1 && v.length < 5 && v.every((c) => /^#[0-9a-f]{6}$/i.test(c))
PLACE.fx = (v) => Array.isArray(v) && v.length < 7 && new Set(v.map((f) => f?.type)).size === v.length && v.every(shape({ type: one(...EFFECTS.map((e) => e.id)), amount: number(0, 1), speed: number(0.2, 3), inks: INKS }, ['type']))
PLACE.matte = () => false // solo se puede quitar
const side = number(0, 0.9)
PLACE.crop = (v) => shape({ l: side, t: side, r: side, b: side }, ['l', 't', 'r', 'b'])(v) && v.l + v.r < 0.96 && v.t + v.b < 0.96
const VIDEO = { stable: one(...LEVELS.map((l) => l.id)), smooth: one('mix', 'flow'), cutout: bool }
const FIELDS = {
  clips: { ...PLACE, ...VIDEO, ...SOUND, at: time, in: time, out: time, hold: number(0.1, 600), zoom: number(0.02, 10), x: number(-5, 5), y: number(-5, 5), fit: one('cover', 'contain', 'blur'), transition: shape({ type: one(...TRANSITIONS.slice(1).map((t) => t.id)), duration: number(0.1, 5), dir: one('left', 'right', 'up', 'down', 'in', 'out'), amount: number(0.3, 2), more: () => true }, ['type', 'duration']) },
  audio: { ...SOUND, at: time, in: time, out: time, duck: bool, track: (v) => Number.isInteger(v) && v >= 0 && v < 20 },
  captions: { at: time, duration: number(0.1, 600), track: (v) => Number.isInteger(v) && v >= 0 && v < 20 },
  effects: { type: one('adjust', 'filter', 'zone', ...EFFECTS.map((e) => e.id)), at: time, duration: number(0.1, 3600), amount: number(0, 1), speed: number(0.2, 3), inks: INKS, color: COLOR, filter: FILTER, lut: PLACE.lut, grade: PLACE.grade, x: number(-1, 2), y: number(-1, 2), size: number(0.01, 2), tall: number(0.05, 10), angle: number(-180, 180), shape: one('oval', 'box'), look: one('blur', 'pixel', 'solid', 'lens'), fill: hex, track: (v) => Number.isInteger(v) && v >= 0 && v < 20 },
  texts: {
    ...POSE, inks: shape({ main: hex, ink: hex, paper: hex, accent: hex }), behind: bool, window: hex, gradient: hex, bend: number(-1, 1), text: (v) => typeof v === 'string' && v.length <= 500, at: time, duration: number(0.1, 3600), x: number(0, 1), y: number(0, 1), size: number(0.02, 4), shape: one(...SHAPES.map((s) => s.id)), tall: number(0.005, 60), hollow: bool, round: number(0, 0.5), color: hex, font: (v) => typeof v === 'string' && v.length < 80, bold: bool, italic: bool,
    align: one('left', 'center', 'right'), stroke: shape({ color: hex, width: number(0, 0.4) }, ['color', 'width']), box: shape({ color: hex, opacity: number(0, 1) }, ['color']), shadow: shape({ color: hex, blur: number(0, 0.8) }, ['color', 'blur']), spacing: number(-0.1, 0.6), line: number(0.8, 2.5),
  },
  overlays: { ...PLACE, ...VIDEO, ...SOUND, at: time, in: time, out: time, duration: number(0.1, 3600), blend: one(...BLENDS.slice(1).map(([id]) => id)), x: number(-5, 5), y: number(-5, 5), size: number(0.02, 16), track: (v) => Number.isInteger(v) && v >= 0 && v < 20 },
}
const CAPTION = { color: hex, accent: hex, back: hex, upper: bool, bare: bool, only: bool, style: one('outline', 'box', 'plain'), size: number(0.03, 0.15), y: number(0, 1), highlight: (v) => bool(v) || v === 'box', font: (v) => typeof v === 'string' && v.length < 80 }
const REQUIRED = { clips: ['at', 'in', 'out', 'zoom', 'x', 'y'], audio: ['at', 'in', 'out'], texts: ['text', 'at', 'duration', 'x', 'y', 'size', 'color'], overlays: ['at', 'x', 'y', 'size'], effects: ['type', 'at', 'duration'], captions: ['at', 'duration'] }

/** Una máscara nueva, con lo que no se haya dicho de ella. */
const withMask = (values, item, project) => { const { width = 1, height = 1 } = project.media[item.media] ?? {}; return values.mask && !item.mask ? { ...newMask(values.mask, height / width), ...values } : values }

const INK = (v) => ['main', 'ink', 'paper', 'accent', 'none'].includes(v) || hex(v)
const PART = { ruta: (v) => typeof v === 'string' && v.length < 4000, circulo: (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), texto: (v) => typeof v === 'string' && v.length <= 60, usar: bool, pos: (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite), letra: number(2, 100), ancho: number(5, 300), color: INK, trazo: number(0.2, 40), mover: one(...MOVES), eje: (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite), espera: number(0, 60), vel: number(0.1, 5), trazar: (v) => bool(v) || number(0.1, 20)(v) }
function checkParts(parts) {
  if (!Array.isArray(parts) || !parts.length || parts.length > 80) throw new Error('«piezas» es una lista de 1 a 80')
  return parts.map((part, i) => {
    for (const [k, v] of Object.entries(part)) if (!Object.hasOwn(PART, k) || !PART[k](v)) throw new Error(`pieza ${i + 1}: «${k}» no vale${k === 'mover' ? `; hay ${MOVES.join(', ')}` : ''}`)
    if (part.ruta) { try { pointsOf(part.ruta) } catch (e) { throw new Error(`pieza ${i + 1}: ${e.message}`) } } else if (!part.circulo && part.texto === undefined) throw new Error(`pieza ${i + 1}: falta «ruta», «circulo» o «texto»`)
    return part
  })
}
const HINTS = {
  color: (v) => (typeof v === 'string' ? ': «#rrggbb»' : `: {${ADJUST.map((a) => a.id).join(', ')}} de -1 a 1`),
  filter: () => `: {id: ${FILTERS.map((f) => f.id).join('|')}, amount 0-1}`,
  enter: () => `: {type: ${ANIMATIONS.map((a) => a.id).join('|')}, duration}`,
  exit: () => `: {type: ${ANIMATIONS.map((a) => a.id).join('|')}, duration}`,
  loop: () => `: {type: ${LOOPS.map((l) => l.id).join('|')}, speed 0.2-3}`,
}
/** Repasa los valores antes de guardarlos. `null` quita el ajuste. */
function clean(fields, values, required = []) {
  if (!values || typeof values !== 'object') throw new Error('faltan «valores»')
  return Object.fromEntries(Object.entries(values).map(([key, value]) => {
    if (!Object.hasOwn(fields, key)) throw new Error(`«${key}» no se puede cambiar aquí; vale: ${Object.keys(fields).join(', ')}`)
    if (value === null) {
      if (required.includes(key)) throw new Error(`«${key}» no se puede quitar`)
      return [key, undefined]
    }
    if (!fields[key](value)) throw new Error(`valor no válido en «${key}» (${String(JSON.stringify(value)).slice(0, 60)})${HINTS[key]?.(value) ?? ''}`)
    return [key, value]
  }))
}

/** Avisa de las transiciones que no han podido repartirse: el plano que entra tapa el final del que sale. */
function warnCovered(project, ids, say) {
  const found = layout(project).flatMap((p, i, all) => { const [a, b] = p.clip.transition?.more ?? []; return ids.includes(p.clip.id) && a < 0.02 && b > 0.1 ? [`${project.media[all[i - 1].clip.media].name} (${r2(p.start)} s)`] : [] })
  if (found.length) say?.(`A estos planos no les quedaba toma y la transición tapa su final: ${found.join(', ')}. Si ahí hay algo que leer (una animación, un rótulo), que acabe antes o dale más duración`)
}
/** Avisa si a un texto se le ha partido una línea por no caber. */
async function warnBroken(project, id, say) {
  const { item } = need(project, id)
  if (item.shape || !item.text) return
  await loadFonts(project)
  const { width, height } = frameSize(project.format, 1080)
  const broken = brokenText(item, width, height)
  if (broken) say?.(`«${item.text.slice(0, 30)}» no cabe de ancho y sale en ${broken.lines} líneas: para que no se parta, size ${broken.size} como mucho`)
}
const need = (project, id, list) => {
  const found = find(project, id)
  if (!found) throw new Error(`no existe «${id}»`)
  if (list && found.list !== list) throw new Error('esa operación no vale para ese elemento')
  return found
}
const when = (value, fallback) => {
  if (value === undefined && fallback !== undefined) return fallback
  if (!time(value)) throw new Error('falta «tiempo» o no es válido')
  return value
}

/** Trae al proyecto un archivo de la carpeta que aún no se ha importado. */
export async function bring(project, id, files) {
  if (typeof id !== 'string') throw new Error('falta «archivo»')
  if (project.media[id]) return { id, ...project.media[id] }
  const file = files.find((f) => f.id === id)
  if (!file) throw new Error(`no hay ningún archivo «${id}»`)
  return (await importFiles([{ file: file.file }]))[0]
}
/** Una LUT puede ser un archivo sin importar todavía. */
async function withLut(project, values, files) {
  for (const id of [values?.lut?.id, values?.person?.lut?.id]) {
    if (!id || LOGS.some((l) => l.id === id) || project.media[id]) continue
    const { id: key, ...media } = await bring(project, id, files)
    if (media.kind !== 'lut') throw new Error('ese archivo no es una LUT')
    project = { ...project, media: { ...project.media, [key]: media } }
  }
  return project
}

const OPS = {
  async anadir(project, { archivo, tiempo, posicion, capa, valores, solo_sonido }, files, say) {
    const item = await bring(project, archivo, files)
    if (solo_sonido && item.kind === 'video') {
      if (!(await preview(archivo, 'video'))?.audio) throw new Error(`«${item.name}» no tiene sonido`)
      const { id, ...media } = item
      const audio = { id: newId(), media: id, at: when(tiempo, 0), in: 0, out: Math.floor(item.duration * 1000) / 1000, volume: 1 }
      const next = settle({ ...project, media: { ...project.media, [id]: media }, audio: [...project.audio, audio] }, project)
      return valores ? update(valores.duck ? await markVoices(next) : next, audio.id, clean(FIELDS.audio, valores, REQUIRED.audio)) : next
    }
    if (item.kind === 'lut') throw new Error('una LUT se pone con «cambiar» en un clip')
    const before = new Set(['clips', 'audio', 'overlays'].flatMap((l) => project[l].map((i) => i.id)))
    // «mover» y «posicion» cuentan clips; «tiempo», segundos.
    // Se coloca ya con lo que va a durar: así cabe en un hueco justo sin apartar a los demás.
    const cut = item.kind === 'video' && valores ? clean(FIELDS.clips, Object.fromEntries(Object.entries(valores).filter(([k]) => ['in', 'out', 'hold', 'speed'].includes(k))), REQUIRED.clips) : {}
    // Una foto en la pista principal, sin «tiempo» ni «posicion», va al final, como los vídeos.
    const last = item.kind === 'image' && capa === false && tiempo === undefined && posicion === undefined
    let next = addMedia(project, [{ ...item, take: cut }], { time: last ? clipsEnd(project) : when(tiempo, 0), index: posicion, main: item.kind === 'video' && !capa && tiempo !== undefined })
    next = settle(next, project)
    let added = ['clips', 'audio', 'overlays'].flatMap((l) => next[l]).find((i) => !before.has(i.id))
    if (item.kind === 'video' && capa) next = update(toOverlay(next, added.id), added.id, { at: when(tiempo, 0) })
    if (item.kind === 'image' && capa === false && next.overlays.includes(added)) {
      next = settle(toClip({ ...next, overlays: next.overlays.map((o) => (o.id === added.id ? { ...o, duration: number(0.1, 600)(valores?.hold) ? valores.hold : 3 } : o)) }, added.id), next)
      if (posicion !== undefined) next = moveClip(next, added.id, posicion)
    }
    if (!valores) return next
    added = need(next, added.id)
    if (item.duration && valores.out > item.duration + 0.05) say(`«${item.name}» dura ${r2(item.duration)} s: «out» se queda ahí y lo que falte es un hueco`)
    if (valores.duck) next = await markVoices(next)
    return update(await withLut(next, valores, files), added.item.id, withMask(clean(FIELDS[added.list], valores, REQUIRED[added.list]), added.item, next))
  },
  async partir_en_golpes(project, { id, veces = 2 }) {
    need(project, id, 'clips')
    if (![2, 3, 4].includes(veces)) throw new Error('«veces» es 2, 3 o 4')
    if (!(await canBurst(project, id, veces))) throw new Error(`«${project.media[need(project, id).item.media]?.name}» es corta para partirla en ${veces} golpes: no sigue lo bastante después de lo que se ve. Prueba con menos golpes o con otra toma`)
    return burst(project, id, veces)
  },
  /** Otra toma vista por 2 o 3 ventanas sobre lo que haya. */
  async ventanas(project, { archivo, tiempo, duracion, cuantas = 2, desde = 0, entrada = 0 }, files) {
    if (![2, 3].includes(cuantas)) throw new Error('«cuantas» es 2 o 3')
    if (!number(0.3, 60)(duracion)) throw new Error('falta «duracion», en segundos')
    if (!number(0, 10)(entrada) || entrada * (cuantas - 1) > duracion - 0.2) throw new Error('con esa «entrada» la última ventana no llega a verse')
    const { id, ...media } = await bring(project, archivo, files)
    if (media.kind !== 'video' && media.kind !== 'image') throw new Error(`«${media.name}» no es un vídeo ni una foto`)
    if (media.kind === 'video' && desde + duracion > media.duration + 0.05) throw new Error(`«${media.name}» dura ${r2(media.duration)} s: no llega desde ${desde}`)
    const next = { ...project, media: { ...project.media, [id]: media } }
    return settle(openWindows(next, id, { at: when(tiempo), duration: duracion, from: desde, count: cuantas, wait: entrada, turn: turnOf(project) }), project)
  },
  /** Varios vídeos o fotos a la vez, en bandas que llenan la pantalla. */
  async bandas(project, { archivos, tiempo, duracion, entrada = 0, en, sonido = false }, files) {
    if (!Array.isArray(archivos) || archivos.length < 2 || archivos.length > 60) throw new Error('«archivos» son de 2 a 60: [id o { archivo, desde }, …]')
    const n = en ?? (archivos.length <= 5 ? archivos.length : 3)
    if (!Number.isInteger(n) || n < 2 || n > 5) throw new Error('«en» es cuántas bandas a la vez, de 2 a 5')
    if (archivos.length % n) throw new Error(`con ${n} bandas, los archivos tienen que ser múltiplo de ${n}: sobran ${archivos.length % n}`)
    if (!number(0.3, 120)(duracion)) throw new Error('falta «duracion», en segundos')
    if (!number(0, 60)(entrada)) throw new Error('«entrada» son los segundos entre una banda y la siguiente')
    const frame = frameSize(project.format, 1080)
    const upright = frame.height > frame.width
    const [bw, bh] = upright ? [frame.width, frame.height / n] : [frame.width / n, frame.height]
    const start = when(tiempo)
    const fine = (v) => Math.round(v * 1000) / 1000
    let next = project
    for (const [k, one] of archivos.entries()) {
      const [i, round] = [k % n, Math.floor(k / n)]
      const from = start + round * duracion + i * entrada
      const { archivo, desde = 0 } = typeof one === 'string' ? { archivo: one } : one
      const { id, ...media } = await bring(next, archivo, files)
      if (media.kind !== 'video' && media.kind !== 'image') throw new Error(`«${media.name}» no es un vídeo ni una foto`)
      // Cada una se queda hasta que la cambia la de la tanda siguiente.
      const lasts = fine(k + n < archivos.length ? duracion : duracion - i * entrada)
      if (lasts < 0.1) throw new Error('con esa «entrada» la última banda no llega a verse')
      if (media.kind === 'video' && desde + lasts > media.duration + 0.05) throw new Error(`«${media.name}» dura ${r2(media.duration)} s: no llega desde ${desde}`)
      const [shape, wanted] = [media.width / media.height, bw / bh]
      const extra = 1 - (shape > wanted ? wanted / shape : shape / wanted)
      // De alto se quita más de abajo: arriba suelen estar las caras.
      const crop = shape > wanted ? { l: extra / 2, r: extra / 2, t: 0, b: 0 } : { l: 0, r: 0, t: extra * 0.4, b: extra * 0.6 }
      const place = { x: upright ? 0.5 : (i + 0.5) / n, y: upright ? (i + 0.5) / n : 0.5, size: bw / frame.width }
      const lapse = media.kind === 'image' ? { duration: lasts } : { in: desde, out: fine(desde + lasts), volume: sonido ? 1 : 0 }
      next = { ...next, media: { ...next.media, [id]: media }, overlays: [...next.overlays, { id: newId(), media: id, at: fine(from), track: i, ...place, crop, ...lapse }] }
    }
    return settle(next, project)
  },
  async texto(project, { valores, estilo, debajo }, files, say) {
    const above = debajo === undefined ? null : need(project, debajo === 'anterior' ? project.texts.at(-1)?.id : debajo, 'texts').item
    const [made, id] = addText(project, 0, TEXT_STYLES.find((t) => t.id === estilo)?.values)
    const next = update(made, id, clean(FIELDS.texts, { ...(above && { at: above.at, duration: above.duration, x: above.x, y: above.y, ...(above.angle && { angle: above.angle }) }), ...valores }, REQUIRED.texts))
    await warnBroken(next, id, say)
    if (!above) return next
    const { width, height } = frameSize(project.format, 1080)
    const [a, b] = [above, find(next, id).item].map((t) => textBox(t, width, height))
    const gap = (a.h + b.h) / 2 + height * 0.006
    const turn = ((above.angle ?? 0) * Math.PI) / 180
    return update(next, id, { x: r2((above.x - (Math.sin(turn) * gap) / width) * 100) / 100, y: r2((above.y + (Math.cos(turn) * gap) / height) * 100) / 100 })
  },
  /** Varios planos a la vez: cada uno va a su sitio sin que el orden importe. */
  colocar(project, { planos }) {
    if (!Array.isArray(planos) || !planos.length) throw new Error('falta «planos»: [{id, at?, in?, out?, hold?}, …]')
    const wanted = new Map(planos.map(({ id, ...values }) => [id, clean(FIELDS.clips, values, [])]))
    for (const id of wanted.keys()) if (need(project, id).list !== 'clips') throw new Error(`«${id}» no está en la pista principal`)
    return { ...project, clips: project.clips.map((c) => (wanted.has(c.id) ? { ...c, ...wanted.get(c.id) } : c)).sort((a, b) => a.at - b.at) }
  },
  async cambiar(project, { id, ids, valores }, files, say) {
    if (ids !== undefined) {
      const all = ids === 'clips' ? project.clips.map((c) => c.id) : ids
      if (!Array.isArray(all) || !all.length) throw new Error('«ids» es una lista, o "clips" para todos los de la pista principal')
      for (const one of all) project = await OPS.cambiar(project, { id: one, valores }, files, say)
      return project
    }
    const { list, item } = need(project, id)
    const values = clean(FIELDS[list], valores, REQUIRED[list])
    const total = project.media[item.media]?.duration
    if (total && values.out > total + 0.05) say?.(`«${project.media[item.media].name}» dura ${r2(total)} s: «out» se queda ahí`)
    if (values.duck) {
      project = await markVoices(project)
      if (!voicesOf(project).length) say?.('«duck» no hace nada todavía: transcribe la voz o ponle subtítulos')
    }
    if (values.hold && !item.hold) throw new Error('«hold» solo vale para fotos y congelados; usa «congelar»')
    if ('hold' in values && !values.hold) throw new Error('«hold» no se puede quitar')
    if ('duration' in values && item.duration === undefined) throw new Error('un vídeo encima se acorta con in/out')
    if (values.fit === 'cover') values.fit = undefined
    const { transition, ...rest } = values
    let next = update(await withLut(project, values, files), id, withMask(rest, item, project))
    // Un plano sin sonido va con la música: al cambiarle la velocidad sigue ocupando lo mismo, y se ve más o menos toma.
    if (list === 'clips' && ('speed' in values || 'curve' in values) && !('out' in values) && !('in' in values) && (values.volume ?? item.volume) === 0) {
      const [now, before] = [lengthOf(find(next, id).item), lengthOf(item)]
      if (Math.abs(now - before) > 0.002) next = trim({ ...next, clips: next.clips.filter((c) => c.id === id) }, id, 'out', before - now).clips.reduce((p, c) => ({ ...p, clips: p.clips.map((o) => (o.id === id ? c : o)) }), next)
      const left = before - lengthOf(find(next, id).item)
      if (left > 0.02) say?.(`a la toma no le queda material para llenar su sitio a esa velocidad: el plano dura ${r2(left)} s menos y deja hueco`)
    }
    if ('mask' in values && !values.mask) return update(next, id, { ...Object.fromEntries(Object.keys(item).filter((k) => k.startsWith('mask')).map((k) => [k, undefined])), keys: noMask(item).keys })
    if (list === 'texts' && ['text', 'size', 'font', 'spacing'].some((k) => k in values)) await warnBroken(next, id, say)
    if (!('transition' in values)) return next
    const crossed = putTransition(settle(next, project), id, transition)
    warnCovered(crossed, [id], say)
    return crossed
  },
  claves(project, { id, ajuste, puntos = [] }) {
    const { list, item } = need(project, id)
    if (!Object.hasOwn(FIELDS[list], ajuste) || !['zoom', 'size', 'x', 'y', 'angle', 'opacity', 'volume', ...MASK_KEYS].includes(ajuste)) throw new Error('ese ajuste no admite claves aquí')
    if (!Array.isArray(puntos) || puntos.length > 200 || puntos.some((p) => !Array.isArray(p) || !time(p[0]) || !FIELDS[list][ajuste](p[1]))) throw new Error('puntos no válidos')
    const { [ajuste]: gone, ...keys } = item.keys ?? {} // eslint-disable-line no-unused-vars
    const place = placeOf(project, id)
    if (puntos.length) keys[ajuste] = puntos.map(([t, v]) => [Math.round(keyTime(place, t) * 1000) / 1000, v]).sort((a, b) => a[0] - b[0])
    return update(project, id, { keys: Object.keys(keys).length ? keys : undefined })
  },
  /** Mueve un elemento en los golpes de la canción. */
  async golpear(project, { id, cuando = 'fuertes', efecto = 'crecer', fuerza, quitar }) {
    need(project, id)
    if (quitar) return calmDown(project, id)
    if (!PUNCHES.some((p) => p.id === efecto)) throw new Error(`«efecto»: ${PUNCHES.map((p) => p.id).join(', ')}`)
    if (fuerza !== undefined && !(efecto === 'sacudida' ? number(0.5, 45) : number(0.5, 3))(fuerza)) throw new Error('«fuerza»: de 0.5 a 3 (1.2 crece un 20 %), o grados en la sacudida')
    if (!Array.isArray(cuando) && !WHEN.some((w) => w.id === cuando)) throw new Error(`«cuando»: ${WHEN.map((w) => w.id).join(', ')} o [segundos del montaje]`)
    if (Array.isArray(cuando) && !cuando.every(time)) throw new Error('«cuando» lleva segundos del montaje')
    const place = placeOf(project, id)
    const all = Array.isArray(cuando) ? null : await hitTimes(project, place.start, place.end - 0.05)
    return punch(project, id, all ? (cuando === 'fuertes' ? all.fuertes.map((h) => h.at) : all[cuando]) : cuando, efecto, fuerza)
  },
  async normalizar(project, { id }) {
    const { item } = need(project, id)
    if (!['video', 'audio', 'nest'].includes(project.media[item.media]?.kind)) throw new Error('no tiene sonido')
    return update(project, id, { gain: await gainOf(project, item) })
  },
  async ritmo(project, { id, cada = 1 }) {
    const { item } = need(project, id)
    const { kind } = project.media[item.media] ?? {}
    if (kind !== 'video' && kind !== 'audio') throw new Error('no tiene sonido')
    const heard = await hearMusic(await preview(item.media, kind))
    if (heard.beats.length < 4) throw new Error('No encuentro un ritmo claro.')
    return update(project, id, { markers: marksOf(heard, Math.max(0.5, Number(cada) || 1)) })
  },
  async efecto(project, { tipo, tiempo, duracion = 1, valores = {} }, files) {
    const values = clean(FIELDS.effects, { ...valores, type: tipo, at: when(tiempo), duration: duracion }, REQUIRED.effects)
    const [next, id] = addEffect(await withLut(project, valores, files), tipo, tiempo)
    return update(next, id, values)
  },
  filtro(project, { filtro, tiempo, duracion = 3, intensidad = 1 }) {
    const values = clean(FIELDS.effects, { filter: { id: filtro, amount: intensidad }, at: when(tiempo), duration: duracion })
    return addEffect(project, 'filter', tiempo, values)[0]
  },
  nuevo_subtitulo(project, { tiempo, duracion = 2, texto }) {
    if (!String(texto ?? '').trim()) throw new Error('falta «texto»')
    const [next, id] = addCaption(project, when(tiempo))
    return writeCaption(update(next, id, clean(FIELDS.captions, { duration: duracion })), id, String(texto))
  },
  async encuadrar(project, { id }) {
    const { item } = need(project, id, 'clips')
    if (item.hold) throw new Error('solo vale para vídeos')
    return update(project, id, await followPeople(project, item))
  },
  async dividir_escenas(project, { id }) {
    const { item } = need(project, id, 'clips')
    if (item.hold) throw new Error('solo vale para vídeos')
    return splitAt(project, id, await findScenes(item.media, item.in, item.out))
  },
  async color_auto(project, { id }) {
    if (!project.media[need(project, id).item.media]?.width) throw new Error('no tiene imagen')
    return update(project, id, { color: await autoColor(project, id) })
  },
  cerrar_huecos: (project) => closeGaps(project),
  async poner_parejas(project, { videos, orden = 'fecha', tiempo }, files) {
    const known = files.filter((f) => f.kind === 'video')
    const wanted = videos ?? (await Promise.all(known.map(async (f) => ((await notesOf(f.id))?.mics?.length ? f.id : null)))).filter(Boolean)
    if (!wanted.length) throw new Error('no hay parejas; usa antes «sincronizar»')
    const chosen = wanted.map((id) => files.find((f) => f.id === id) ?? (() => { throw new Error(`no hay ningún archivo «${id}»`) })())
    const sorted = orden === 'dado' ? chosen : await sortFiles(chosen, orden === 'nombre' ? 'nombre' : 'fecha')
    return placePairs(project, sorted.map((f) => f.id), (p, id) => bring(p, id, files), { time: tiempo === undefined ? undefined : when(tiempo) })
  },
  async ordenar(project, { por = 'fecha' }, files) { return sortClips(project, por === 'nombre' ? 'nombre' : 'fecha', files) },
  async limpiar_habla(project, { ids, silencio = 0.5, muletillas = true, repeticiones = true, mas = [], acercar }, files, say) {
    const wanted = ids ?? layout(project).map((p) => p.clip.id)
    for (const id of wanted) need(project, id)
    if (!number(0.15, 10)(silencio)) throw new Error('«silencio» va de 0.15 a 10 segundos')
    if (!Array.isArray(mas)) throw new Error('«mas» es una lista de palabras o frases')
    const [next, report] = await cleanTalk(project, wanted, { silencio, muletillas, repeticiones, mas: mas.map(String), acercar: number(1, 1.5)(acercar) ? acercar : undefined })
    say(report)
    return next
  },
  quitar_tramos(project, { id, tramos }) {
    need(project, id)
    if (!Array.isArray(tramos) || !tramos.length || tramos.some((t) => !Array.isArray(t) || !time(t[0]) || !time(t[1]) || t[1] <= t[0])) throw new Error('«tramos» es [[inicio, fin], …] en segundos del original')
    return dropParts(project, id, tramos)
  },
  /** Cada plano dice cuántos golpes dura; los segundos los pone el editor. */
  async montar_golpes(project, { planos, tiempo, capa = false }, files, say) {
    if (!Array.isArray(planos) || !planos.length || planos.length > 200) throw new Error('falta «planos»: [{archivo, desde, golpes, valores?}, …]')
    const { pulso, dura_un_golpe: beat } = await hitTimes(project)
    const from = number(0, 1e5)(tiempo) ? tiempo : clipsEnd(project) || pulso[0]
    // El primer plano empieza donde se pide; los demás, en su golpe.
    const first = pulso.findIndex((t) => t > from + beat * 0.25)
    if (first < 0) throw new Error('ahí ya no hay canción')
    const begun = Math.abs((pulso[first - 1] ?? -1) - from) <= beat * 0.25
    const place = (n) => { const i = first - (begun ? 1 : 0) + n; const k = Math.floor(i); if (k >= pulso.length) return pulso.at(-1) + (i - pulso.length + 1) * beat; const a = k < 0 ? pulso[0] + k * beat : pulso[k]; return a + (i - k) * ((pulso[k + 1] ?? a + beat) - a) }
    let next = project
    let count = 0
    const spots = []
    const short = []
    for (const [n, { archivo, desde = 0, golpes = 2, valores }] of planos.entries()) {
      if (!(golpes >= 0.25 && golpes <= 64)) throw new Error(`plano ${n + 1}: «golpes» va de 0.25 a 64`)
      const item = await bring(project, archivo, files)
      if (item.kind !== 'video' && item.kind !== 'image') throw new Error(`«${item.name}» no es un vídeo ni una foto`)
      const [a, b] = [n ? place(count) : from, place(count + golpes)]
      count += golpes
      const values = clean(FIELDS[capa ? 'overlays' : 'clips'], valores ?? {}, [])
      const before = new Set([...next.clips, ...next.overlays].map((c) => c.id))
      next = addMedia(next, [item], { time: a, over: Boolean(capa), main: !capa })
      const { id } = [...next.clips, ...next.overlays].find((c) => !before.has(c.id))
      const lasts = Math.round((b - a) * 1000) / 1000
      next = update(next, id, { at: Math.round(a * 1000) / 1000, ...(item.kind === 'image' ? { [capa ? 'duration' : 'hold']: lasts } : { in: desde, out: desde + lasts, volume: 0 }), ...values })
      if (item.kind === 'video') {
        // Con otra velocidad, la toma que haga falta para llenar sus golpes.
        const made = find(next, id).item
        const out = made.reverse ? made.out : Math.min(item.duration, sourceFrom(made, lasts))
        next = update(next, id, { out })
        if (lasts - lengthOf(find(next, id).item) > 0.03) short.push(`${n + 1} (${r2(lasts - lengthOf(find(next, id).item))} s)`)
      }
      spots.push([r2(a), id])
    }
    say?.({ planos: spots, hasta: r2(place(count)), ...(short.length && { se_quedan_cortos: short, nota: 'A esas tomas no les queda material desde donde empiezan y dejan hueco: empieza antes (desde) o dales menos golpes.' }) })
    return next
  },
  async montar_ritmo(project, { musica, archivos, cada = 2, desde, hasta, capa = false, sonido = false, orden = archivos === 'elegir' ? 'fecha' : 'dado', incluir = [], excluir = [], fotos = false, golpes = false }, files, say) {
    need(project, musica, 'audio')
    const choosing = archivos === 'elegir'
    if (!choosing && (!Array.isArray(archivos) || !archivos.length)) throw new Error('falta «archivos»: "elegir", [id, …] o [{ archivo, tramos: [[inicio, fin]] }, …]')
    const pace = (n) => { if (!(Number(n) >= 0.5)) throw new Error('«cada» son golpes: 0.5, 1, 2, 4… o [[segundo, golpes], …]'); return Number(n) < 1 ? 0.5 : Math.min(32, Math.round(n)) }
    const every = Array.isArray(cada) ? cada.map(([s, n]) => [Number(s) || 0, pace(n)]).sort((a, b) => a[0] - b[0]) : pace(cada)
    let chosen = null
    let slots = 0
    if (choosing) {
      slots = (await slotsOf(project, musica, { every, from: desde, to: hasta })).length - 1
      chosen = await chooseTakes(files, project.format, { count: slots, photos: Boolean(fotos), keep: incluir, drop: excluir })
      if (!chosen.chosen.length) throw new Error('no hay tomas analizadas: usa antes {op:"analizar"}')
      if (orden === 'al_reves') chosen.chosen.reverse()
    }
    // Las que elige él empiezan por el principio de la toma, como suele hacer Pedro.
    const asked = choosing ? chosen.chosen.map((f) => ({ archivo: f.id, start: true })) : archivos.map((a) => (typeof a === 'string' ? { archivo: a } : a))
    const rank = choosing || orden === 'dado' ? null : (await sortFiles(asked.map((a) => files.find((f) => f.id === a.archivo)).filter(Boolean), orden === 'al_reves' ? 'fecha' : orden)).map((f) => f.id)
    if (rank && orden === 'al_reves') rank.reverse()
    if (rank) asked.sort((a, b) => rank.indexOf(a.archivo) - rank.indexOf(b.archivo))
    const takes = []
    for (const { archivo, tramos, start } of asked) {
      const item = await bring(project, archivo, files)
      if (item.kind !== 'video' && item.kind !== 'image') throw new Error(`«${item.name}» no es un vídeo ni una foto`)
      const notes = item.kind === 'image' ? null : await notesOf(archivo)
      takes.push({ item, parts: item.kind === 'image' ? [[0, 60]] : tramos ?? visible((start ? null : notes?.best) ?? [[0, item.duration]], notes?.bad) })
    }
    const [next, report] = await toTheBeat(project, musica, takes, { every, from: desde, to: hasta, over: Boolean(capa), sound: Boolean(sonido), once: choosing })
    let done = next
    if (golpes) {
      const known = new Set([...project.clips, ...project.overlays].map((c) => c.id))
      const ids = next.clips.filter((c) => !known.has(c.id)).sort((a, b) => a.at - b.at).map((c) => c.id)
      const { sube } = await hitTimes(next).catch(() => ({ sube: [] }))
      const [split, spots] = await sprinkle(next, ids, sube)
      done = split
      report.golpes_en = spots
    }
    say({ ...report, ...(chosen && { fuera: whyLeft(chosen.left), ...(report.tomas_puestas < slots && { huecos_sin_toma: slots - report.tomas_puestas, nota: 'No hay más momentos distintos. Llena el resto con sus fotos (fotos:true), alarga los planos (cada) o acaba ahí la canción; no metas repetidas.' }) }) })
    return done
  },
  async cambiar_archivo(project, { id, archivo }, files) {
    const { item } = need(project, id)
    const file = await bring(project, archivo, files)
    if (file.kind !== project.media[item.media]?.kind) throw new Error('tiene que ser del mismo tipo')
    return swapMedia(project, id, file)
  },
  mover_corte(project, { id, segundos }) {
    need(project, id, 'clips')
    if (!Number.isFinite(segundos)) throw new Error('falta «segundos»')
    const next = roll(project, id, segundos)
    if (next === project) throw new Error('no hay un clip pegado delante')
    return next
  },
  agrupar(project, { ids }) { for (const id of ids ?? []) need(project, id); if (!(ids?.length > 1)) throw new Error('hacen falta al menos dos «ids»'); return setGroup(project, ids, true) },
  desagrupar(project, { ids }) { for (const id of ids ?? []) need(project, id); return setGroup(project, ids ?? [], false) },
  duplicar(project, { id }) { need(project, id); const [next, copy] = duplicate(project, id); return ownNest(next, copy) },
  copiar_aspecto(project, { de, a }) { const source = need(project, de); for (const id of a ?? []) need(project, id); return pasteLook(project, source, a ?? []) },
  forma(project, { forma, contorno, valores = {} }) {
    if (!SHAPES.some((s) => s.id === forma)) throw new Error(`«forma» es una de: ${SHAPES.map((s) => s.id).join(', ')}`)
    const [next, id] = addText(project, when(valores.at, 0), newShape(contorno ? `${forma}:hollow` : forma))
    return update(next, id, clean(FIELDS.texts, valores, REQUIRED.texts))
  },
  /** Un dibujo animado hecho a mano: uno de los que hay o, con «piezas», uno inventado para este vídeo. */
  dibujo(project, { dibujo, piezas, nombre, valores = {} }) {
    if (piezas === undefined && !DOODLES.some((d) => d.id === dibujo)) throw new Error(`«dibujo» es uno de: ${DOODLES.map((d) => d.id).join(', ')}. O invéntalo con «piezas»`)
    const own = piezas && { parts: checkParts(piezas), doodle: 'propio', name: String(nombre ?? 'Dibujo').slice(0, 40), text: piezas.find((p) => p.usar)?.texto ?? '' }
    const [next, id] = addText(project, when(valores.at, 0), { ...newDoodle(dibujo ?? 'estrellas'), ...(own && { ...own, size: 0.35, tall: 1 }) })
    return update(next, id, clean(FIELDS.texts, valores, REQUIRED.texts))
  },
  estilo_dibujos(project, { estilo, colores = {}, letra }) {
    if (!LOOKS.some((l) => l.id === estilo)) throw new Error(`«estilo» es uno de: ${LOOKS.map((l) => l.id).join(', ')}`)
    if (!shape({ main: hex, ink: hex, paper: hex, accent: hex })(colores)) throw new Error('«colores»: {main, ink, paper, accent}, cada uno «#rrggbb»')
    if (letra !== undefined && !FONTS.includes(letra)) throw new Error('«letra» tiene que ser una de «Letras»')
    return { ...project, drawing: { look: estilo, ...colores, ...(letra && { font: letra }) } }
  },
  pegatina(project, { emoji, valores = {} }) {
    if (typeof emoji !== 'string' || !emoji || emoji.length > 20) throw new Error('falta «emoji»')
    const [next, id] = addText(project, when(valores.at, 0), { text: emoji, size: 0.25, color: '#ffffff', sticker: true })
    return update(next, id, clean(FIELDS.texts, valores, REQUIRED.texts))
  },
  async igualar_color(project, { de, a }) {
    need(project, de)
    if (!Array.isArray(a) || !a.length) throw new Error('falta «a»: [ids]')
    let next = project
    for (const id of a) { need(next, id); next = update(next, id, { grade: await matchColor(next, id, de) }) }
    return next
  },
  camaras(project, { id, cortes }) {
    need(project, id)
    if (!Array.isArray(cortes) || !cortes.length || cortes.some((c) => !Array.isArray(c) || !time(c[0]) || !Number.isInteger(c[1]))) throw new Error('«cortes» es [[segundo del montaje, cámara], …]')
    return castCams(project, id, cortes)
  },
  deslizar(project, { id, segundos }) { need(project, id); if (!Number.isFinite(segundos)) throw new Error('falta «segundos»'); return slip(project, id, segundos) },
  pista(project, { lista, numero = 0, oculta, muda, bloqueada, volumen }) {
    if (volumen !== undefined && !number(0, 2)(volumen)) throw new Error('«volumen» va de 0 a 2')
    if (!['clips', ...TIMED].includes(lista)) throw new Error(`«lista» es una de: clips, ${TIMED.join(', ')}`)
    const values = Object.fromEntries(Object.entries({ hidden: oculta, muted: muda, locked: bloqueada, volume: volumen === 1 ? null : volumen }).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v === 0 ? 0 : v || undefined]))
    return setTrack(project, lista, lista === 'clips' ? undefined : numero, values)
  },
  rampa(project, { id, velocidad = 5 }) {
    if (!number(2, 10)(velocidad)) throw new Error('«velocidad» va de 2 a 10')
    const next = rampJoint(project, need(project, id).item.id, velocidad)
    if (next === project) throw new Error('ese clip no va pegado al anterior')
    return settle(next, project)
  },
  transiciones(project, { tipo, duracion, ids, direccion, intensidad }, files, say) {
    if (tipo && !TRANSITIONS.slice(1).some((t) => t.id === tipo)) throw new Error('«tipo» no válido')
    const made = tipo && newTransition(tipo, { dir: direccion, amount: intensidad })
    if (made && !FIELDS.clips.transition(made)) throw new Error('«intensidad» va de 0.3 a 2')
    if (made && direccion && made.dir !== direccion) throw new Error(`«direccion» no vale para ${tipo}`)
    const chosen = layout(project).filter((p, i, all) => (joined(all, i) || p.overlap) && (!ids || ids.includes(p.clip.id))).map((p) => p.clip.id)
    const next = chosen.reduce((p, id) => settle(putTransition(p, id, tipo ? { ...made, duration: Math.min(5, Math.max(0.1, duracion ?? made.duration)) } : null), p), project)
    if (tipo) warnCovered(next, chosen, say)
    return next
  },
  subproyecto(project, { ids, nombre }) {
    if (!Array.isArray(ids) || !ids.length) throw new Error('falta «ids»')
    for (const id of ids) need(project, id)
    return nest(project, ids, String(nombre ?? '').slice(0, 60) || undefined)[0]
  },
  deshacer_subproyecto(project, { id }) {
    if (!isNest(project, need(project, id).item)) throw new Error('no es un subproyecto')
    return unnest(project, id)[0]
  },
  borrar: (project, { id }) => remove(project, need(project, id).item.id),
  cortar: (project, { tiempo, id }) => split(project, when(tiempo), id && need(project, id).item.id),
  mover(project, { id, posicion }) {
    need(project, id, 'clips')
    if (!Number.isInteger(posicion)) throw new Error('falta «posicion»')
    return moveClip(project, id, posicion)
  },
  congelar: (project, { tiempo, segundos = 2, dentro }) => freeze(project, when(tiempo), number(0.1, 60)(segundos) ? segundos : 2, Boolean(dentro)),
  async quitar_silencios(project, { id }) {
    const { item } = need(project, id, 'clips')
    if (item.hold) throw new Error('ese clip no tiene sonido')
    return cutSilences(project, id, await waveform(item.media, 'video'), PEAKS)
  },
  separar_audio: (project, { id }) => detachAudio(project, need(project, id, 'clips').item.id),
  poner_encima: (project, { id }) => toOverlay(project, need(project, id, 'clips').item.id),
  pasar_a_clip: (project, { id }) => toClip(project, need(project, id, 'overlays').item.id),
  async color_a_todos(project, { valores }, files) {
    const { color, filter, lut } = PLACE
    return updateClips(await withLut(project, valores, files), clean({ color, filter, lut }, valores))
  },
  marcador: (project, { tiempo, id }) => toggleMarker(project, when(tiempo), id && need(project, id).item.id),
  async subtitulos_de_archivos(project) {
    const words = new Map(await Promise.all([...new Set(project.clips.map((c) => c.media))].map(async (id) => [id, (await notesOf(id))?.words])))
    const placed = placeWords(project, (id) => words.get(id))
    if (!placed.length) throw new Error('ningún clip está transcrito; usa «transcribir» antes')
    return buildCaptions(project, placed)
  },
  mover_fotos(project, { ids, fuerza = 1 }) {
    if (ids !== undefined && !Array.isArray(ids)) throw new Error('«ids» es una lista')
    const [next, done] = liven(project, ids, Math.min(3, Math.max(0.3, Number(fuerza) || 1)))
    if (!done.length) throw new Error('no hay fotos quietas')
    return next
  },
  async capitulo(project, { antes_de, texto, hora, negro = 2.5, sigue = 2, valores = {} }) {
    const { item } = need(project, antes_de, 'clips')
    if (!String(texto ?? '').trim()) throw new Error('falta «texto»')
    const [next, ids] = addChapter(project, item.id, texto, { small: hora, gap: Math.min(10, Math.max(0.2, Number(negro))), over: Math.min(10, Math.max(0, Number(sigue))) })
    return Object.keys(valores).length ? update(next, ids[0], clean(FIELDS.texts, valores, REQUIRED.texts)) : next
  },
  borrar_subtitulos: (project) => clearCaptions(project),
  proyecto: (project, { valores }) => ({ ...project, ...clean({ background: hex, format: (v) => Object.hasOwn(FORMATS, v), fps: number(12, 60), short: number(240, 2160) }, valores, ['format', 'fps', 'short']) }),
  subtitulo(project, { id, texto }) {
    const item = project.captions.find((i) => i.id === id)
    if (!item) throw new Error(`no existe el subtítulo «${id}»`)
    const text = String(texto ?? '')
    return text === captionText(item) ? project : text.trim() ? writeCaption(project, id, text) : remove(project, id)
  },
  estilo_subtitulos: (project, { valores }) => styleCaptions(project, clean(CAPTION, valores, ['style', 'size', 'y', 'highlight'])),
}

/** Aplica las operaciones en orden. Si una falla, no cambia nada y dice cuál. */
/** Pone en el montaje lo que se acaba de crear, o cambia la versión anterior por la nueva. */
export async function placeAnimation(project, item, { tiempo, capa, transparente, sustituye, duracion }) {
  const next = importMedia(project, [item])
  if (sustituye && ['clips', 'overlays'].some((l) => project[l].some((i) => i.media === sustituye))) {
    const swapped = ['clips', 'overlays'].flatMap((l) => next[l].filter((i) => i.media === sustituye)).reduce((p, i) => {
      const whole = i.out - i.in > project.media[sustituye].duration - 0.05
      const q = swapMedia(p, i.id, item)
      return whole ? update(q, i.id, { out: item.duration }) : q
    }, next)
    const { [sustituye]: old, ...media } = swapped.media // eslint-disable-line no-unused-vars
    return { ...swapped, media }
  }
  if (sustituye) { const { [sustituye]: old, ...media } = next.media; next.media = media } // eslint-disable-line no-unused-vars
  const over = Boolean(capa ?? transparente)
  // Se dibuja en fotogramas enteros: lo que sobre de la duración pedida se recorta, para no mover lo de detrás.
  return settle(addMedia(next, [{ ...item, take: { out: Math.min(item.duration, duracion ?? item.duration) } }], { time: when(tiempo, 0), over, main: !over }), project)
}

/** «con»: lo que se pone empieza y acaba con ese plano, capa o texto. «retraso»: segundos que espera a entrar. */
export function anchored(project, operation) {
  if (operation?.con === undefined) return operation
  const { con, retraso = 0, ...rest } = operation
  const found = need(project, con)
  const cutOf = (p) => p.start + (p.overlap ? p.clip.transition?.more?.[1] ?? p.overlap / 2 : 0)
  let [from, to] = [found.item.at, found.item.at + lengthOf(found.item)]
  if (found.list === 'clips') {
    const places = layout(project)
    const i = places.findIndex((p) => p.clip.id === con)
    ;[from, to] = [cutOf(places[i]), places[i + 1]?.overlap ? cutOf(places[i + 1]) : places[i].end]
  }
  from += Math.max(0, Number(retraso) || 0)
  if (to - from < 0.1) throw new Error('con ese «retraso» no le queda tiempo: ese plano acaba antes')
  const [at, duration] = [from, to - from].map((v) => Math.round(v * 1000) / 1000)
  if (['texto', 'dibujo', 'forma', 'pegatina'].includes(rest.op)) return { ...rest, valores: { at, duration, ...rest.valores } }
  if (rest.op === 'sonido') return { tiempo: at, ...rest }
  return { tiempo: at, duracion: duration, hasta: Math.round(to * 1000) / 1000, ...rest }
}
/** `say(datos)`: lo que una operación quiera contar además del montaje. */
export async function operate(project, operations, files, say = () => {}) {
  if (!Array.isArray(operations) || !operations.length) throw new Error('Faltan las operaciones.')
  let next = project
  for (const [i, asked] of operations.entries()) {
    const operation = { ...asked }
    try {
      if (!Object.hasOwn(OPS, operation?.op)) throw new Error(`no existe; valen: ${Object.keys(OPS).join(', ')}`)
      next = settle(await OPS[operation.op](next, anchored(next, operation), files, say), next)
    } catch (e) {
      throw new Error(`Operación ${i + 1} (${operation?.op}): ${e.message.replace(/\.$/, '')}. No se ha cambiado nada.`)
    }
  }
  return tidy(next)
}
