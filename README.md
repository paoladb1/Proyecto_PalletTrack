# PalletTrack

Sistema de gestiÃ³n de almacenes con una interfaz Angular y Angular Material, servido por Express.

## Desarrollo

- `npm.cmd start`: compila Angular y despuÃ©s inicia Express en `http://localhost:3001`.
- `npm.cmd run start:server`: inicia Express sin compilar.
- Para desarrollo, ejecuta `npm.cmd run start:server` y `npm.cmd run dev` en terminales separadas; Angular estarÃ¡ en `http://localhost:4200`.
- `npm.cmd run build`: compila la interfaz de producciÃ³n en `frontend/dist/frontend/browser`.

Express sirve la aplicaciÃ³n Angular Material en `/`. La interfaz anterior se conserva como referencia y respaldo en `/legacy/`.

## Supabase

1. Configura `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` en `.env`. Usa Ãºnicamente la clave publicable; nunca pongas una `service_role` en el frontend.
2. Ejecuta en orden `database/migrations/20261202_supabase_products.sql`, `database/migrations/20261203_remove_demo_product.sql` y `database/migrations/20261204_product_warehouses.sql`, `database/migrations/20261206_dispatch_immutability.sql` y `database/migrations/20261207_product_column_types.sql` y `database/migrations/20261208_auth_registration_compatibility.sql` y `database/migrations/20261209_warehouse_catalog.sql` y `database/migrations/20261210_warehouse_company_scope.sql` y `database/migrations/20261211_warehouse_rls_policies.sql` y `database/migrations/20261212_remove_location_zone.sql` en el SQL Editor de Supabase antes de iniciar la app. La primera migraci?n amplía `Producto`, `Ubicacion` y `Despacho`, crea `Movimiento`, `Telemetria`, `Usuario` y los datos de empresa, aplica RLS por empresa y crea el RPC transaccional para confirmar despachos. La segunda elimina el producto de ejemplo de una versión anterior. La tercera migra las existencias a un mapa por producto y permite nombres de almacén dinámicos. La cuarta restringe los cambios de despachos confirmados y conserva la confirmación transaccional. La quinta convierte las columnas de almacenes y existencias a sus tipos correctos y normaliza valores anteriores. La sexta evita que restricciones de la tabla heredada Usuario bloqueen nuevos registros. La séptima crea el catálogo de almacenes, vincula las ubicaciones existentes y permite administrar posiciones dentro de cada almacén. La octava completa el company_id en instalaciones previas y actualiza el caché de Supabase. La novena reemplaza las políticas RLS del catálogo de almacenes por políticas de acceso por empresa. La décima elimina la columna obsoleta zona y conserva la relación de ubicaciones con almacenes.
3. En Authentication â†’ URL Configuration, agrega `http://localhost:3001` y `http://localhost:4200` como URLs permitidas para desarrollo.
4. Si no quieres solicitar confirmaciÃ³n del correo, en Authentication â†’ Sign In / Providers â†’ Email desactiva `Confirm email`. Esto aplica a todo el proyecto y permite crear cuentas con correos no verificados.
5. Crea la primera cuenta desde la pantalla de registro. Se generarÃ¡ un cÃ³digo de invitaciÃ³n para que las demÃ¡s personas de la empresa compartan el catÃ¡logo. Las cuentas locales anteriores no se migran; deberÃ¡n registrarse en Supabase. Las cuentas creadas antes de desactivar la confirmaciÃ³n podrÃ­an seguir requiriendo que se confirme su correo.
6. Si `public."Producto"` ya tiene registros, asÃ­gnalos a la empresa desde el SQL Editor despuÃ©s del registro: consulta `company_id` en `public.profiles` para el usuario inicial y actualiza `public."Producto".company_id` solo para los registros que deban pertenecerle. No se asignan automÃ¡ticamente para evitar que una cuenta nueva reclame datos existentes.

En desarrollo, deja corriendo `npm.cmd run start:server` y `npm.cmd run dev` en terminales separadas. Reinicia `ng serve` despuÃ©s de cambiar la configuraciÃ³n del proxy; `/api/config` de Angular debe responder con JSON, no con la pÃ¡gina HTML. Si ves `Unexpected token '<'`, detÃ©n el proceso Node anterior que ocupa el puerto 3001 y vuelve a iniciar `npm.cmd run start:server` desde la carpeta raÃ­z. Si la configuraciÃ³n de Supabase falla, la app muestra el error en pantalla y permite reintentar.

Productos, Ubicaciones, Despachos, Consultas, TelemetrÃ­a, Inicio y AdministraciÃ³n ya leen sus datos de Supabase. Los cambios de productos, ubicaciones y empresa se guardan en la base; confirmar un despacho actualiza en una sola transacciÃ³n el estado, las existencias y los registros de movimiento y telemetrÃ­a. Las tablas operativas no reciben ejemplos locales. Asigna el `company_id` correcto a las filas existentes que deban verse en la app; la migraciÃ³n no las reclama automÃ¡ticamente. Los perfiles de usuarios ya registrados se completan si su metadata de Auth contiene los datos de empresa e invitaciÃ³n.

## MongoDB Atlas (prueba de conexiÃ³n)

MongoDB guarda una copia de consulta y auditoría; Supabase sigue siendo la fuente principal del inventario. En MongoDB Atlas, crea un usuario de base de datos, permite la IP desde la que se ejecuta Express en Network Access y copia la URI de conexión del driver. No compartas esa URI: contiene credenciales.

Agrega la URI Ãºnicamente al `.env` local del servidor:

```env
MONGODB_URI=mongodb+srv://<usuario>:<contraseÃ±a>@<cluster>/<base-de-datos>?retryWrites=true&w=majority
```

Si la URI no incluye el nombre de la base, puedes definirlo aparte:

```env
MONGODB_DB=pallettrack
```

Reinicia `npm.cmd run start:server` y abre `http://localhost:3001/api/mongo/status`. Una respuesta con `"connected": true` confirma que Express pudo conectarse y ejecutar un ping. Al abrir Consultas se sincronizan los movimientos y existencias y se registran las búsquedas. La URI se utiliza solo en el servidor y no se envía al navegador.

## OrganizaciÃ³n de Angular

- `frontend/src/app/auth`: inicio de sesiÃ³n, registro, sesiÃ³n y protecciÃ³n de rutas.
- `frontend/src/app/layout`: navegaciÃ³n general y encabezado.
- `frontend/src/app/dashboard`, `products`, `locations`, `dispatches`, `queries`, `telemetry` y `company`: una carpeta por pantalla, con su componente y plantilla.
- `frontend/src/app/data/inventory.service.ts` y `inventory.repository.ts`: estado compartido; `inventory.repository.ts` usa la API REST de Express.
- `frontend/src/app/app.routes.ts`: rutas; las pantallas del panel se cargan al visitarlas.
- Cada componente mantiene su propio `.scss`; `frontend/src/styles/_shared.scss` contiene las reglas reutilizadas entre pantallas.

## API REST

La interfaz usa la API de Express para consultar y modificar inventario. Todas las rutas de datos requieren `Authorization: Bearer <access_token>` de Supabase. El servidor valida la sesiÃƒÂ³n, obtiene la empresa desde `profiles` y limita las consultas a esa empresa; el cliente no puede elegir el `company_id`.

| Recurso | Rutas |
| --- | --- |
| Productos | `GET/POST /api/products`, `GET/PUT/PATCH/DELETE /api/products/:sku` |
| Almacenes | `GET/POST /api/warehouses`, `GET/PUT/PATCH/DELETE /api/warehouses/:id` |
| Ubicaciones | `GET/POST /api/locations`, `GET/PUT/PATCH/DELETE /api/locations/:codigo` |
| Despachos | `GET/POST /api/dispatches`, `GET/PUT/PATCH/DELETE /api/dispatches/:codigo` |
| Movimientos | `GET/POST /api/movements`, `GET/PUT/PATCH/DELETE /api/movements/:id` |
| TelemetrÃƒÂ­a | `GET/POST /api/telemetry`, `GET/PUT/PATCH/DELETE /api/telemetry/:id` |
| Empresa | `GET/PUT /api/company` |
| Inventario para el panel | `GET /api/inventory` |

`PUT` reemplaza los campos editables y `PATCH` modifica solo los campos enviados. Para confirmar un despacho se usa `POST /api/dispatches/:codigo/confirm`; esa operaciÃƒÂ³n actualiza existencias y registra movimiento y telemetrÃƒÂ­a mediante el RPC de Supabase. Un despacho confirmado no se puede eliminar.

## Consultas en MongoDB

Al abrir la pantalla Consultas, Express copia a MongoDB las existencias de productos y los movimientos actuales de la empresa autenticada. Se actualizan las colecciones `consulta_stock` y `consulta_movimientos`; las búsquedas por tarima, lote y producto se registran en `consulta_busquedas`. MongoDB es una copia para consulta y evaluación; Supabase sigue siendo la fuente principal. Si MongoDB no está disponible, la pantalla muestra el error y continúa consultando los datos de Supabase.

Aplica `database/migrations/20261202_supabase_products.sql` en Supabase para habilitar tablas, permisos y polÃƒÂ­ticas de acceso para estas rutas.
