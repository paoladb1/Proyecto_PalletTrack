# PalletTrack

Sistema de gestión de almacenes con una interfaz Angular y Angular Material, servido por Express.

## Desarrollo

- `npm run dev`: inicia Angular en modo desarrollo desde `http://localhost:4200`.
- `npm run build`: compila la interfaz de producción en `frontend/dist/frontend/browser`.
- `npm start`: compila Angular y después inicia Express en el puerto configurado por `PORT` (3000 por defecto).
- `npm run start:server`: inicia Express sin compilar.

Express sirve la aplicación Angular Material en `/`. La interfaz anterior se conserva como referencia y respaldo en `/legacy/`.

Los productos, ubicaciones, despachos, movimientos y lecturas locales usan las claves de `localStorage` que ya tenía la interfaz anterior.

## Organización de Angular

- `frontend/src/app/auth`: inicio de sesión, registro, sesión y protección de rutas.
- `frontend/src/app/layout`: navegación general y encabezado.
- `frontend/src/app/dashboard`, `products`, `locations`, `dispatches`, `queries`, `telemetry` y `company`: una carpeta por pantalla, con su componente y plantilla.
- `frontend/src/app/data/inventory.service.ts`: estado y persistencia compartidos del inventario.
- `frontend/src/app/app.routes.ts`: rutas; las pantallas del panel se cargan al visitarlas.
- Cada componente mantiene su propio `.scss`; `frontend/src/styles/_shared.scss` contiene las reglas reutilizadas entre pantallas.
