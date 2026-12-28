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
    if (window.location.pathname.startsWith('/video/')) setTimeout(reload, 3000)
    else update(true)
  },
  onRegisteredSW(_url, registration) {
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
