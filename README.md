# PalletTrack

Sistema de gestión de almacenes con una interfaz Angular y Angular Material, servido por Express.

## Desarrollo

- `npm.cmd start`: compila Angular y después inicia Express en `http://localhost:3001`.
- `npm.cmd run start:server`: inicia Express sin compilar.
- Para desarrollo, ejecuta `npm.cmd run start:server` y `npm.cmd run dev` en terminales separadas; Angular estará en `http://localhost:4200`.
- `npm.cmd run build`: compila la interfaz de producción en `frontend/dist/frontend/browser`.

Express sirve la aplicación Angular Material en `/`. La interfaz anterior se conserva como referencia y respaldo en `/legacy/`.

## Supabase

1. Configura `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` en `.env`. Usa únicamente la clave publicable; nunca pongas una `service_role` en el frontend.
2. Ejecuta `database/migrations/20261202_supabase_products.sql` en el SQL Editor de Supabase antes de iniciar la app. La migración amplía `Producto`, `Ubicacion` y `Despacho` sin quitar sus columnas existentes; crea `Movimiento`, `Telemetria` y los datos de empresa; aplica RLS por empresa y crea el RPC transaccional para confirmar despachos.
3. En Authentication → URL Configuration, agrega `http://localhost:3001` y `http://localhost:4200` como URLs permitidas para desarrollo.
4. Si no quieres solicitar confirmación del correo, en Authentication → Sign In / Providers → Email desactiva `Confirm email`. Esto aplica a todo el proyecto y permite crear cuentas con correos no verificados.
5. Crea la primera cuenta desde la pantalla de registro. Se generará un código de invitación para que las demás personas de la empresa compartan el catálogo. Las cuentas locales anteriores no se migran; deberán registrarse en Supabase. Las cuentas creadas antes de desactivar la confirmación podrían seguir requiriendo que se confirme su correo.
6. Si `public."Producto"` ya tiene registros, asígnalos a la empresa desde el SQL Editor después del registro: consulta `company_id` en `public.profiles` para el usuario inicial y actualiza `public."Producto".company_id` solo para los registros que deban pertenecerle. No se asignan automáticamente para evitar que una cuenta nueva reclame datos existentes.

En desarrollo, deja corriendo `npm.cmd run start:server` y `npm.cmd run dev` en terminales separadas. Reinicia `ng serve` después de cambiar la configuración del proxy; `/api/config` de Angular debe responder con JSON, no con la página HTML. Si ves `Unexpected token '<'`, detén el proceso Node anterior que ocupa el puerto 3001 y vuelve a iniciar `npm.cmd run start:server` desde la carpeta raíz. Si la configuración de Supabase falla, la app muestra el error en pantalla y permite reintentar.

Productos, Ubicaciones, Despachos, Consultas, Telemetría, Inicio y Administración ya leen sus datos de Supabase. Los cambios de productos, ubicaciones y empresa se guardan en la base; confirmar un despacho actualiza en una sola transacción el estado, las existencias y los registros de movimiento y telemetría. Las tablas operativas no reciben ejemplos locales. Asigna el `company_id` correcto a las filas existentes que deban verse en la app; la migración no las reclama automáticamente. Los perfiles de usuarios ya registrados se completan si su metadata de Auth contiene los datos de empresa e invitación. La migración solo crea `PRO-001` con 120 unidades en Almacén Norte al registrar una cuenta nueva si ese SKU todavía no existe.

## MongoDB Atlas (prueba de conexión)

MongoDB es opcional y, por ahora, solo se usa para comprobar la conexión; la app sigue guardando el inventario en Supabase. En MongoDB Atlas, crea un usuario de base de datos, permite la IP desde la que se ejecuta Express en Network Access y copia la URI de conexión del driver. No compartas esa URI: contiene credenciales.

Agrega la URI únicamente al `.env` local del servidor:

```env
MONGODB_URI=mongodb+srv://<usuario>:<contraseña>@<cluster>/<base-de-datos>?retryWrites=true&w=majority
```

Si la URI no incluye el nombre de la base, puedes definirlo aparte:

```env
MONGODB_DB=pallettrack
```

Reinicia `npm.cmd run start:server` y abre `http://localhost:3001/api/mongo/status`. Una respuesta con `"connected": true` confirma que Express pudo conectarse y ejecutar un ping; todavía no significa que los registros de PalletTrack se estén guardando en MongoDB. La URI se utiliza solo en el servidor y no se envía al navegador.

## Organización de Angular

- `frontend/src/app/auth`: inicio de sesión, registro, sesión y protección de rutas.
- `frontend/src/app/layout`: navegación general y encabezado.
- `frontend/src/app/dashboard`, `products`, `locations`, `dispatches`, `queries`, `telemetry` y `company`: una carpeta por pantalla, con su componente y plantilla.
- `frontend/src/app/data/inventory.service.ts` y `inventory.repository.ts`: estado compartido y lecturas/escrituras en Supabase.
- `frontend/src/app/app.routes.ts`: rutas; las pantallas del panel se cargan al visitarlas.
- Cada componente mantiene su propio `.scss`; `frontend/src/styles/_shared.scss` contiene las reglas reutilizadas entre pantallas.
