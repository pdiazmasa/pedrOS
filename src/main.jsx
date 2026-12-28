import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.jsx'
import 'leaflet/dist/leaflet.css'

// Busca una versión nueva al abrir la app y al volver a ella; si la hay, se recarga sola.
// Con un proyecto de vídeo abierto espera a que salgas de él.
const update = registerSW({
  immediate: true,
  onNeedRefresh: function reload() {
    if (window.location.pathname.startsWith('/video/')) {
      // El editor enseña un botón; si no se pulsa, se actualiza al salir del proyecto.
      window.newVersion = () => update(true)
      window.dispatchEvent(new Event('version-nueva'))
      setTimeout(reload, 3000)
    } else update(true)
  },
  onRegisteredSW(_url, registration) {
    setInterval(() => registration?.update().catch(() => {}), 10 * 60 * 1000)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration?.update().catch(() => {})
    })
  },
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
