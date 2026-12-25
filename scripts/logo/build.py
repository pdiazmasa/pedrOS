"""Genera el logo vectorial (public/logo.svg) y los iconos PNG de la app.

Uso: python3 build.py   (requiere cairosvg)
Todo se construye con rectángulos, círculos y estrellas centrados, así que el
dibujo es simétrico respecto a los ejes vertical, horizontal y diagonales.
"""
from math import cos, sin, radians
from pathlib import Path
import cairosvg

BLUE, WHITE = '#0b1b3f', '#ffffff'
public = Path(__file__).resolve().parents[2] / 'public'


def square(half, color, radius=0, diamond=False):
    turn = ' transform="rotate(45)"' if diamond else ''
    return f'<rect x="{-half}" y="{-half}" width="{2 * half}" height="{2 * half}" rx="{radius}" fill="{color}"{turn}/>'


def star(tip, diagonal, notch, color, outline=0):
    """Estrella de ocho puntas: cuatro largas en los ejes y cuatro cortas en las diagonales."""
    points = []
    for i in range(16):
        r = notch if i % 2 else (tip if i % 4 == 0 else diagonal)
        a = radians(i * 22.5 - 90)
        points.append(f'{r * cos(a):.2f},{r * sin(a):.2f}')
    stroke = f' stroke="{color}" stroke-width="{outline}" stroke-linejoin="round"' if outline else ''
    return f'<polygon points="{" ".join(points)}" fill="{color}"{stroke}/>'


mark = '\n    '.join([
    # Contorno exterior: cuadrado y rombo redondeado fundidos
    square(178, WHITE), square(189, WHITE, 90, True),
    square(140, BLUE), square(162, BLUE, 63, True),
    # Rombo interior
    square(148, WHITE, 49, True), square(116, BLUE, 28, True),
    # Anillo y estrella, que pasa por encima
    f'<circle r="91" fill="none" stroke="{WHITE}" stroke-width="20"/>',
    star(128, 66, 52, BLUE, 22), star(128, 66, 52, WHITE), star(48, 40, 29, BLUE),
])


def svg(scale, rounded=0):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <title>pedrOS</title>
  <rect width="512" height="512" rx="{rounded}" fill="{BLUE}"/>
  <g transform="translate(256 256) scale({scale})">
    {mark}
  </g>
</svg>
'''


(public / 'logo.svg').write_text(svg(0.92, 96), encoding='utf-8')
(public / 'favicon.svg').write_text(svg(1, 96), encoding='utf-8')
# Los iconos del móvil llenan el cuadro: el sistema recorta las esquinas (0.78 = zona segura).
for name, size in [('icon-512', 512), ('icon-192', 192), ('apple-touch-icon', 180)]:
    cairosvg.svg2png(bytestring=svg(0.78).encode(), write_to=str(public / f'{name}.png'), output_width=size, output_height=size)
