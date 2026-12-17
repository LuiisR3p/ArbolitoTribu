# Arbolito de la Tribu 🌲🥾

Página para la **Tribu Sin Guía**: cada persona crea su arbolito, comparte el enlace en el grupo y los demás le cuelgan notas en adornos de sendero (mochila, bota, brújula, piña, linterna, montaña). Las notas se abren el **25 de diciembre a las 00:00, hora de Colombia**.

## Cómo funciona

- **Crear arbolito**: nombre + PIN de 4 números. Los nombres son únicos (sin importar mayúsculas ni tildes). Recibe un enlace (`/a/CODIGO`).
- **Directorio de la tribu**: "Ver los arbolitos de la tribu" lista a todos los que ya crearon su arbolito (con buscador) y marca a quién ya le escribiste.
- **Dejar nota**: cualquiera con el enlace escribe su nombre, la nota (máx. 600 letras) y elige un adorno.
- **Abrir notas**: solo el dueño (con su PIN) y solo desde el 25 de diciembre. Cada nota se abre como una postal.
- **Ocultar nota**: el dueño puede ocultar una nota que no le guste.
- **Otro celular**: botón "¿Ya tienes un arbolito?" → nombre + PIN (o solo el PIN desde el enlace del arbolito). 5 intentos fallidos bloquean 15 minutos.

## Tecnología

- Vite + TypeScript + three.js (escena 3D, sin framework).
- Supabase: tablas en el schema privado `arbolito`; el navegador solo usa las funciones `public.arbolito_*` (ver `supabase/migrations/`). La fecha de apertura y los permisos se validan en la base de datos, no en el navegador.
- Publicado en Vercel (`vercel.json` reescribe `/a/*` a `index.html`).

## Desarrollo

```bash
npm install
npm run dev            # http://localhost:5173
# Modo de prueba sin base de datos real:
#   http://localhost:5173/?mock            (antes del 25)
#   http://localhost:5173/?mock&unlocked   (simula que ya es 25)
npm run build
```

Para cambiar la fecha de apertura: `update arbolito.config set unlock_at = '2026-12-25 00:00:00-05';`
