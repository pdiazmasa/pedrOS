# pedrOS

ERP personal: una aplicación web en producción que reúne en un solo sitio las herramientas que uso a diario para organizar mi vida y mis proyectos. Cada persona inicia sesión con su cuenta y trabaja con sus propios datos.

## Pantallas

- **Hoy** (`Dashboard`): entreno que toca, comida (calorías y proteína), peso, lectura.
- **Salud** (`Gym`): fuerza por series, carrera, calendario, peso, calorías y récords.
- **Finanzas** (`Finanzas`): inversiones y gastos; se actualizan solos (función `finance-sync`).
- **Biblia** (`Bible`): lectura diaria y progreso.
- **Más** (`More`): películas, libros, viajes (`Chronopath`), modo oscuro y aviso de las 23:00.

## Tecnologías

React 19 y Vite, Supabase (autenticación y base de datos PostgreSQL), Tailwind CSS, React Router, Recharts, Leaflet, PapaParse, pdf.js y vite-plugin-pwa.

## Cómo ejecutarlo en local

```bash
npm install
npm run dev
```

Necesita un archivo `.env.local` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (proyecto de Supabase propio). Para generar la versión de producción: `npm run build`.
