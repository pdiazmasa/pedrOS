/** Modo claro u oscuro. Se guarda en este dispositivo; index.html lo aplica antes de pintar. */
const KEY = 'pedros_dark'

export const isDark = () => document.documentElement.classList.contains('dark')

export function setDark(on) {
  document.documentElement.classList.toggle('dark', on)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on ? '#000000' : '#ffffff')
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    // Sin almacenamiento, dura hasta recargar.
  }
}
