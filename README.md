# pedrOS

ERP personal: una aplicación web en producción que reúne en un solo sitio las herramientas que uso a diario para organizar mi vida y mis proyectos. Cada persona inicia sesión con su cuenta y trabaja con sus propios datos.

## Módulos

- **Panel principal** (`Dashboard`) con el resumen de la actividad.
- **Calendarios** (`Calendars`) con vistas de mes y de semana (FullCalendar).
- **Tableros tipo kanban** (`Trellos`) con tarjetas que se arrastran entre columnas.
- **Finanzas** (`Finanzas`) con gráficos (Recharts) e importación de datos en CSV.
- **Gimnasio** (`Gym`) con biblioteca de ejercicios con imágenes.
- **Contactos**, **Notas**, **Películas** y **Gestor de contraseñas**.
- **Chronopath**: mapa de viajes integrado (ver el repositorio [chronopath](https://github.com/pdiazmasa/chronopath)).
- **Inicio de sesión** con Supabase.

## Tecnologías

React 19 y Vite, Supabase (autenticación y base de datos PostgreSQL), Tailwind CSS, React Router, FullCalendar, Recharts, Leaflet, PapaParse, pdf.js y vite-plugin-pwa.

## Cómo ejecutarlo en local

```bash
npm install
npm run dev
```

Necesita un proyecto de Supabase propio; el cliente está en `src/supabaseClient.js`. Para generar la versión de producción: `npm run build`.
