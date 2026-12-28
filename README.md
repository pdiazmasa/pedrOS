# pedrOS

ERP personal: una aplicación web en producción que reúne en un solo sitio las herramientas que uso a diario para organizar mi vida y mis proyectos. Cada persona inicia sesión con su cuenta y trabaja con sus propios datos.

## Pantallas

- **Hoy** (`Dashboard`): entreno que toca, comida (calorías y proteína), peso, lectura.
- **Salud** (`Gym`): fuerza por series, carrera, calendario, peso, calorías y récords.
- **Finanzas** (`Finanzas`): inversiones, que se actualizan solas (función `finance-sync`), y gastos fijos.
- **Biblia** (`Bible`): lectura diaria y progreso.
- **Más** (`More`): ajedrez, películas, libros, viajes (`Chronopath`), editor de vídeo (`Video`; los vídeos no salen del dispositivo), avisos y modo oscuro.

Cada domingo la función `backup` guarda una copia de todos los datos.

## Editator

`desktop/` es el programa de Windows del editor de vídeo: una ventana (Electron) que carga `/video` de esta web y le da acceso a las carpetas que eliges. GitHub crea el instalador (`.github/workflows/editator.yml`) cuando cambia esa carpeta. `desktop/claude/` es el complemento para que Claude vea y edite el montaje abierto; lo que puede hacer está en `src/video/remote.js`.

## Tecnologías

React 19 y Vite, Supabase (autenticación y base de datos PostgreSQL), Tailwind CSS, React Router, Recharts, Leaflet y vite-plugin-pwa.

## Cómo ejecutarlo en local

```bash
npm install
npm run dev
```

Necesita un archivo `.env.local` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (proyecto de Supabase propio). Para generar la versión de producción: `npm run build`.
