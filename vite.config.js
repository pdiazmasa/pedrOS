import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// La librería que distingue personas manda estadísticas de uso a Google. Aquí no: se le quita la dirección.
const quiet = {
  name: 'sin-estadisticas',
  apply: 'build',
  transform(code, id) {
    if (!id.includes('tasks-vision/vision_bundle')) return null
    const address = 'https://odml.pa.googleapis.com/v1/log'
    if (!code.includes(address)) this.error('Ha cambiado la dirección de las estadísticas de tasks-vision: hay que quitar la nueva.')
    return { code: code.replaceAll(address, 'data:,'), map: null }
  },
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    quiet,
    react(),
    tailwindcss(),   // ← CRÍTICO: Tailwind CSS v4 vía plugin de Vite
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['logo.svg', 'favicon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'pedrOS',
        short_name: 'pedrOS',
        description: 'Tu sistema operativo personal',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait-primary',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/apple-touch-icon.png',
            sizes: '180x180',
            type: 'image/png',
            purpose: 'apple touch',
          },
        ],
      },
      workbox: {
        importScripts: ['push-sw.js'],
        // Muy grandes: se guardan la primera vez que se usan. Solo vale para lo que no cambia de nombre en cada versión;
        // si cambia, una ventana abierta desde antes ya no lo encontraría.
        globIgnores: ['**/rnnoise-*.js', '**/vision_wasm*', '**/face_detection*'],
        runtimeCaching: [
          {
            // Letras, reducción de ruido y recorte de personas del editor: se guardan al usarlas.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && (url.pathname.endsWith('.woff2') || /\/rnnoise-|\/vision_|personas\.tflite$/.test(url.pathname)),
            handler: 'CacheFirst',
            options: { cacheName: 'letras', expiration: { maxEntries: 200 } },
          },
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/bible/') || url.pathname === '/world.json',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'bible' },
          },
          {
            // Todo menos las fotos: son privadas y no se guardan en el dispositivo.
            urlPattern: ({ url }) => url.hostname.endsWith('.supabase.co') && !url.pathname.startsWith('/storage/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-cache',
              networkTimeoutSeconds: 10,
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 5,
              },
            },
          },
        ],
      },
    }),
  ],
})
