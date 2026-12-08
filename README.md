# Terra: mapa de venta de terrenos en marca blanca

Plataforma SaaS multi-marca para lotificadoras e inmobiliarias. Cada marca muestra sus fraccionamientos en un mapa interactivo con su dominio, logo y colores; sus vendedores controlan el estado de cada terreno, captan prospectos, emiten cotizaciones y registran ventas con contrato y comprobante en PDF.

## Qué hace

- **Mapa interactivo** — Mapa SVG propio (sin SDK de mapas): arrastrar, pellizcar, rueda del ratón, botones de zoom y teclado (Tab recorre los terrenos, Enter abre, Escape cierra, flechas mueven, `+`/`-` acercan, `0` centra). Cada terreno se colorea por estado: libre, en visita, apartado, vendido. En celular la ficha del terreno es una hoja inferior.
- **Multi-marca por dominio** — Un solo código y una sola base Postgres. `src/proxy.ts` resuelve la marca por el host y la pasa a la app en una cabecera interna (la que mande el navegador se descarta). Toda consulta lleva `tenant_id`.
- **Tema desde el servidor** — El layout inyecta los colores de la marca en `<html>`, sin parpadeo al cargar.
- **KML/KMZ** — El admin sube el KMZ del fraccionamiento; el servidor lo lee (sin entidades externas, con límites de tamaño y de zip-bomb), calcula área, perímetro y medidas de cada lado, y muestra una vista previa antes de guardar. Al volver a subirlo se actualiza la geometría y se conservan estado y precio. El archivo original no se guarda.
- **Estados que decide el servidor** — Cada cambio es un `UPDATE` condicional: si otro vendedor se adelantó, la API responde `409` y la pantalla muestra el estado real. Un terreno en visita, apartado o vendido solo lo cambia quien lo puso así o un admin. Las visitas caducan en el servidor (`visita_expira_at`) sin cron. Todo cambio queda en la bitácora `terreno_eventos`.
- **Mapa en vivo** — Con Supabase Realtime cada cambio llega al instante a todos los navegadores; si no hay conexión, refresco cada 15 s.
- **Prospectos con reparto por marca** — Formulario público con validación, campo trampa y límite por IP. Botón de WhatsApp. El admin elige el reparto: *automático* (turno al vendedor que lleva más tiempo sin uno), *manual* (el admin asigna) o *bolsa* (el primero que pulsa **Tomar**). Un prospecto sobre un terreno que alguien tiene en visita o apartado va directo a esa persona. Aviso por correo opcional (Resend).
- **Panel del admin de la marca (`/admin`)** — Resumen de inventario y prospectos, proyectos (subir KMZ, publicar u ocultar), precios por m² (uno por uno o CSV), usuarios (alta con contraseña temporal, rol, restablecer, desactivar), ventas, prospectos y bitácora con filtros y exportación CSV.
- **Superadmin de la plataforma (`/superadmin`)** — Acceso y cookie aparte. Alta y edición de marcas (dominio, colores con vista previa, logo hasta 300 KB guardado en la base, contacto, WhatsApp, duración de visita), alta de admins de cada marca y suspensión (el sitio deja de responder en menos de 60 s y las sesiones terminan al momento). Cambio de contraseña propia en `/superadmin/cuenta`.
- **Cotización en PDF** — Solo vendedores y admins. Hoja carta con logo y colores de la marca, datos y dibujo del terreno, precio, plan de pagos opcional y vigencia. Cada cotización queda registrada con folio.
- **Ventas con contrato y comprobante** — Botón **Vender** en cada terreno: comprador, beneficiario opcional y forma de pago (contado, o enganche más mensualidades en un día fijo). En una sola transacción el terreno queda vendido y la venta se guarda con copia de los datos (su id es el folio). Dos PDF listos para imprimir: contrato genérico de demostración (con marca de agua, croquis y calendario de pagos) y comprobante de una hoja para el vendedor. Cada vendedor ve sus ventas en **Mi perfil** (`/cuenta`); el admin las ve todas en `/admin/ventas` y puede cancelar una, lo que libera el terreno.
- **Sesiones revocables** — La cookie lleva `session_version`; subirlo cierra todas las sesiones de ese usuario.

## Seguridad

- Contraseñas con scrypt y cookie de sesión firmada (HMAC), HTTP-only.
- Aislamiento por marca en cada consulta; un usuario de otra marca recibe 404. Pruebas automáticas lo verifican.
- RLS activado sin políticas: los roles `anon` y `authenticated` de Supabase no ven nada, así que la llave pública no expone datos.
- **Content-Security-Policy con nonce** por petición (`src/lib/csp.ts`): solo corren los scripts de la app. Además HSTS, `nosniff`, `X-Frame-Options` y `Permissions-Policy`.
- **Límite de peticiones** en login, contraseñas, prospectos, cotizaciones y ventas. Con Upstash Redis el contador se comparte entre todas las instancias de Vercel; sin Upstash usa memoria por instancia.
- **Aviso de errores** (`src/instrumentation.ts`): cada error del servidor queda en los logs de Vercel como una línea JSON y, con `ALERTAS_EMAIL`, llega un correo (máximo uno cada 30 min por error). Nunca incluye cookies ni datos de la petición.
- **Respaldo diario cifrado** de la base con GitHub Actions (`.github/workflows/respaldo.yml`), ver abajo.

## Tecnología

| Capa | Tecnología |
|------|------------|
| Framework | Next.js 16 (App Router, Proxy) |
| Lenguaje | TypeScript estricto |
| Estilos | Tailwind CSS + variables CSS por marca |
| Mapa | Renderizador SVG propio |
| Base de datos | Supabase Postgres con `postgres` (solo servidor), RLS denegar-todo |
| Validación | zod en cada ruta |
| PDF | pdf-lib (fuentes estándar, sin dependencias nativas) |
| Pruebas | Vitest (unitarias + integración con Postgres) |

## Estructura

```
supabase/
├── migrations/            # Esquema SQL (nunca se edita una migración ya aplicada)
├── migrations-bundle.sql  # Todas las migraciones en un script para el SQL Editor
└── seed/kml/              # Fraccionamientos de ejemplo
scripts/db/                # migrate, seed, create-admin, create-superadmin, bundle
src/
├── proxy.ts               # Host → marca, CSP con nonce
├── instrumentation.ts     # Aviso de errores del servidor
├── app/                   # Páginas (mapa, /admin, /superadmin, /cuenta) y rutas /api
├── components/            # Mapa, ficha del terreno, formularios, panel
├── hooks/                 # Inventario en vivo, sesión
└── lib/                   # db/ (consultas por marca), PDF, KML, auth, csp, rateLimit, alertas
```

## Instalar la base (Supabase)

**Desde el celular o sin terminal:** en Supabase → **SQL Editor**, pega todo `supabase/migrations-bundle.sql` y presiona **Run**. Se puede repetir: salta lo que ya está aplicado. Después de agregar una migración nueva se regenera con `bash scripts/db/build-migrations-bundle.sh`.

**Con terminal:**

1. En **Project Settings → Database** copia dos cadenas de conexión:
   - **Session pooler (puerto 5432)** para migraciones y seed.
   - **Transaction pooler (puerto 6543)** para la app en Vercel.
2. `DATABASE_URL="postgres://...:5432/postgres" NEXT_PUBLIC_DEMO=true npm run db:setup` (sin `NEXT_PUBLIC_DEMO` no crea vendedores de demo).

**Mapa en vivo (opcional).** En Supabase → **Realtime → Settings** deja activo **"Allow public access"** y pon `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` en Vercel. La leyenda muestra **En vivo** cuando conecta.

## Alta de una marca nueva

Todo desde **/superadmin**, sin código: datos de la marca, logo y primer admin. Ese admin sube el KMZ y da de alta a sus vendedores en `/admin`.

Para crear tu usuario superadmin la primera vez: `npm run db:superadmin -- tu@correo.com "Tu Nombre"` (imprime una contraseña temporal), o un `INSERT` en el SQL Editor con una contraseña ya cifrada. Formato del hash: `salt:hash` con scrypt (64 bytes, la sal en hex se usa como texto).

Apunta el dominio de la marca a Vercel y se sirve con su marca.

## Primer cliente real (checklist)

1. **Vercel Pro** (el plan Hobby no permite uso comercial) y el dominio de la marca agregado en Vercel → Domains.
2. Quitar `NEXT_PUBLIC_DEMO` en Vercel y volver a desplegar: el modo demo deja entrar a cualquiera como vendedor o admin.
3. `AUTH_SECRET` largo y aleatorio (32+ caracteres).
4. Upstash Redis (plan gratis): `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`.
5. Resend con dominio verificado (`RESEND_API_KEY`, `RESEND_FROM`) y `ALERTAS_EMAIL` con tu correo.
6. Secretos del respaldo en GitHub (ver abajo) y una ejecución manual para comprobarlo.
7. Crear la marca en `/superadmin`, subir su KMZ real y capturar precios.
8. Revisar con un abogado el contrato de ejemplo antes de usarlo con clientes.

## Respaldos

`.github/workflows/respaldo.yml` hace cada día a las 3:00 a.m. (Ciudad de México) un `pg_dump` de la base, lo cifra con AES-256 y lo guarda 30 días como artefacto de la ejecución. Como el repositorio es público, el archivo nunca se sube sin cifrar.

En GitHub → **Settings → Secrets and variables → Actions** crea:

- `SUPABASE_DB_URL`: cadena **Session pooler** (puerto 5432).
- `BACKUP_PASSPHRASE`: una frase larga. Guárdala aparte: sin ella no se puede restaurar.

Para probarlo: **Actions → Respaldo de la base → Run workflow**. Para restaurar, descarga el artefacto y:

```bash
gpg -d terra-AAAA-MM-DD.dump.gpg > terra.dump
pg_restore --no-owner --clean --if-exists -d "postgres://...:5432/postgres" terra.dump
```

## Desarrollo local

```bash
npm install
cp .env.example .env.local   # ajusta DATABASE_URL
npm run db:setup             # necesita Postgres corriendo
npm run dev                  # http://localhost:3000
```

Los hosts desconocidos (como `localhost`) usan `DEFAULT_TENANT_ID`. En modo demo el selector **Marca** cambia de marca.

Revisiones (las mismas que corre el CI en cada PR, con Postgres):

```bash
npm run lint
npm run typecheck
npm test        # las de integración corren si hay DATABASE_URL
npm run build
```

### Acceso demo

Con `NEXT_PUBLIC_DEMO=true`: **Acceso vendedor** → **Vendedor 1**, **Vendedor 2** o **Admin**. El servidor inicia sesión como ese usuario de la marca actual; no se manda ninguna contraseña al navegador.

| Marca | Vendedores | Admin |
|-------|-----------|-------|
| Inmobiliaria Alpha | `vendedor@alpha.com`, `vendedor2@alpha.com` | `admin.demo@alpha.com` |
| Beta Bienes Raíces | `vendedor@beta.com`, `vendedor2@beta.com` | `admin.demo@beta.com` |

## Variables de entorno

| Variable | Descripción |
|----------|-------------|
| `DATABASE_URL` | Conexión a Postgres (solo servidor). En Vercel, puerto 6543 |
| `DATABASE_POOL_MAX` | Opcional, conexiones por instancia (5 por defecto) |
| `DEFAULT_TENANT_ID` | Marca para hosts no registrados (localhost, previews). Vacío = 404 |
| `AUTH_SECRET` | Secreto para firmar las cookies de sesión |
| `AUTH_COOKIE_SECURE` | `false` solo para probar el build de producción por HTTP en local |
| `NEXT_PUBLIC_SUPABASE_URL` | Opcional. URL del proyecto Supabase, activa el mapa en vivo (en build) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Opcional. Llave pública anon (nunca la service role) |
| `NEXT_PUBLIC_DEMO` | `true` activa el modo demo (en build). **Quitar con clientes reales** |
| `DEMO_PASSWORD` | Opcional, contraseña de los vendedores demo del seed |
| `RESEND_API_KEY` | Opcional. Correos de prospectos y alertas |
| `RESEND_FROM` | Opcional, remitente con dominio verificado en Resend |
| `ALERTAS_EMAIL` | Opcional. Correo(s) separados por coma que reciben los errores del servidor |
| `UPSTASH_REDIS_REST_URL` | Opcional. Upstash Redis para el límite de peticiones compartido |
| `UPSTASH_REDIS_REST_TOKEN` | Opcional. Token REST de Upstash |
