# Terra — GIS White-Label Sales Management Platform

A multi-tenant, white-label SaaS platform for real estate agencies to manage lot and subdivision sales through interactive GIS maps. Terra enables property developers and brokers to display available lots, track sales status, and capture leads — all fully customizable per agency brand.

## Features

- **Interactive GIS Map** — SVG-based map with drag, pan, pinch-to-zoom, and mouse-wheel zoom. Polygons are color-coded by status (available, under visit, reserved, sold).
- **Multi-tenant by domain** — One codebase and one Postgres database. `src/proxy.ts` resolves the tenant from the request host and passes it to the app in an internal header (any client-sent value is discarded). Every query is scoped by `tenant_id`.
- **Server-side theming** — The root layout reads the tenant row and injects `--color-primary`, `--color-secondary`, `--color-accent` and `--color-map-bg` into `<html>`, so there is no color flash on load.
- **Single source of truth** — Projects and lots live only in the database. The public inventory shows only published projects of the current tenant.
- **KML/KMZ parsing** — The parser (server-side, `@xmldom/xmldom`, no external entities) computes area, perimeter and side lengths from the polygon geometry (closing point removed). Status and price per m² are read from the description when present. KMZ files are uploaded from the admin panel; the original file is not stored.
- **Seller access** — Signed HTTP-only session cookie + scrypt passwords. A seller can only sign in on their own tenant's domain, and can only change lots of their own tenant.
- **Server-authoritative lot status** — Each change is a conditional `UPDATE` (the status the seller was looking at must still be current), so if another seller got there first the API answers `409` and the UI shows the current status. Every change and every automatic release is logged in `terreno_eventos`.
- **Ownership of held lots** — A lot that is not free (on visit, reserved or sold) can only be changed by the seller who set that status or by an admin; other sellers get `409` with who holds it. Expired visits stop blocking.
- **Visits that expire on the server** — `en_visita` stores `visita_expira_at` (from the tenant's `visita_timeout_min`). Expired visits are released lazily on the next read; no cron needed. The map updates instantly through Supabase Realtime (a trigger broadcasts each status change to the public channel `terra:inventario:<tenant>`; the browser then re-reads the inventory from the API). Polling every 15 s (60 s while live) remains as a fallback.
- **Leads with per-brand distribution** — The public contact form (`POST /api/leads`: zod validation, honeypot field, per-IP limit in memory and in the database via a salted IP hash) stores the lead and offers a WhatsApp button (`wa.me`) when the brand has a number. Each brand's admin picks how new leads are distributed in **/prospectos**: *automático* (round-robin to the active seller who has gone longest without one), *manual* (a pool only the admin sees; the admin assigns) or *bolsa* (a pool open to all sellers; the first to click **Tomar** keeps it). In every mode, a lead about a lot that a seller has on visit or reserved goes straight to that seller. Optional email notification through Resend.
- **Brand admin panel (`/admin`)** — For users with the `admin` role: inventory summary (lots and value by status and project, leads by status and seller), projects (upload a KMZ/KML, server-side parsing with size and zip-bomb limits, preview before saving, publish/hide, re-upload to update geometry while keeping status and price, removing only free lots that are gone), prices per m² (inline or bulk CSV with a preview of the changes; CSV download), users (create with a one-time temporary password, change role, reset password, deactivate; any of these signs the user out everywhere), leads and the status log with filters and CSV export. Every `/api/admin/*` route re-checks the admin session and scopes by its tenant. Everyone can change their own password at `/cuenta`.
- **Platform superadmin (`/superadmin`)** — Separate login and cookie (`terra_super`, never accepted by brand routes). Create and edit brands (id, domain, colors with live preview, contact email, WhatsApp, visit timeout), upload a logo (PNG/JPEG/WebP up to 300 KB, stored in the database and served from `/api/logo/<id>?v=<n>`), create a brand's admins with a one-time temporary password, and suspend/reactivate a brand (its site stops answering once the 60 s domain cache expires; its users' sessions end immediately). `/superadmin` works on any domain, even one without an active brand.
- **PDF quotes** — Sellers and admins (never visitors) download a letter-size quote for a lot from its panel: brand colors and logo, client name, adviser, lot data and drawing, price, optional down payment and monthly instalments (no interest), validity date. Every quote is logged in `cotizaciones`; its id is the folio.
- **Sales with contract and receipt** — A "Vender" button on each lot (sellers and admins) captures buyer, optional beneficiary and payment plan (cash, or down payment + monthly instalments on a fixed day). In one transaction the lot becomes *vendido* and the sale is stored in `ventas` with a copy of the lot, price and seller data (its id is the folio). Two printable PDFs: a generic sale contract (demo template with a watermark, lot sketch and payment calendar annexes) and a one-page receipt for the seller. Sellers see their sales in *Mi perfil* (`/cuenta`); admins see all of them in `/admin/ventas` and can cancel one, which frees the lot. A sold lot with an active sale can't be changed from the status selector.
- **Map accessibility** — Zoom buttons; keyboard: Tab through lots, Enter opens one, Escape closes, arrows pan, `+`/`-` zoom, `0` recenters. On phones the lot panel is a bottom sheet.
- **Revocable sessions** — The session cookie carries `usuarios.session_version`; bumping it (`POST /api/auth/logout` with `{"todas": true}`) signs the user out everywhere.

## Tech Stack

| Layer        | Technology                                   |
|-------------|---------------------------------------------|
| Framework   | Next.js 16 (App Router, Proxy)              |
| Language    | TypeScript (strict)                         |
| Styling     | Tailwind CSS + CSS Custom Properties        |
| Map         | Custom SVG renderer (no external map SDK)   |
| Database    | Supabase Postgres via `postgres` (server-only), RLS deny-all |
| Validation  | zod in route handlers                       |
| Auth        | Session cookie (HMAC-signed) + scrypt passwords, tenant-scoped |
| Tests       | Vitest (unit + Postgres integration)        |

## Project Structure

```
supabase/
├── migrations/        # SQL schema (tenants, usuarios, proyectos, terrenos, eventos, leads) + RLS
└── seed/kml/          # Sample subdivisions used by `npm run db:seed`
scripts/db/
├── migrate.ts         # Applies pending migrations (tracked in terra_migrations)
└── seed.ts            # Demo tenants, projects (from KML) and demo sellers
src/
├── proxy.ts           # Host → tenant resolution (cached 60 s)
├── app/
│   ├── api/terrenos/  # GET inventory of the host tenant · PATCH status (session tenant)
│   ├── api/auth/      # login / demo / logout / me
│   ├── layout.tsx     # Server layout: tenant theme + TenantProvider
│   └── page.tsx       # Loads the tenant's published projects
├── components/        # Header, MapApp, MapContainer, TerrainSidebar, ContactForm
├── hooks/             # useProjects (inventory + visit timers), useAuth
├── lib/
│   ├── db/            # client.ts (connection) · repo.ts (tenant-scoped queries)
│   ├── tenant/        # host.ts (helpers) · resolve.ts · server.ts (getRequestTenant)
│   ├── geo.ts         # Ring normalization, area, perimeter, centroid
│   ├── kmlParser.ts   # KML/KMZ → Terreno[]
│   └── auth.ts        # scrypt hashing + signed session cookies
└── types/
```

## Database setup (Supabase)

1. Create a Supabase project. In **Project Settings → Database** copy two connection strings:
   - **Direct / Session pooler (port 5432)** for migrations and seed.
   - **Transaction pooler (port 6543)** for the app on Vercel.
2. Apply the schema and sample data from your machine:

   ```bash
   DATABASE_URL="postgres://...:5432/postgres" NEXT_PUBLIC_DEMO=true npm run db:setup
   ```

   `db:migrate` and `db:seed` are idempotent. Omit `NEXT_PUBLIC_DEMO=true` to skip the demo sellers.
3. In Vercel, set `DATABASE_URL` (port 6543), `AUTH_SECRET`, `DEFAULT_TENANT_ID` and, for the public demo, `NEXT_PUBLIC_DEMO=true`. Redeploy.

**Live map (optional).** After `npm run db:migrate`, the `terra_terreno_cambio` trigger broadcasts status changes. In Supabase → **Realtime → Settings**, keep **"Allow public access"** enabled (the inventory channel is public). Then set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel and redeploy. The legend shows **En vivo** when connected.

The app connects with the database owner role, so RLS does not get in its way; the `anon` and `authenticated` roles have no access at all, so a leaked Supabase public key exposes nothing.

## Adding a New Tenant

Create it from **/superadmin** (no code, no SQL): brand data, logo and first admin; that admin then uploads the KMZ and adds sellers from `/admin`. First create your superadmin user once:

```bash
npm run db:superadmin -- tu@correo.com "Tu Nombre"   # prints a temporary password
```

Alternatively, with SQL:

```sql
INSERT INTO tenants (id, nombre, dominio, tema, logo_url, email_contacto, whatsapp)
VALUES ('nueva-agencia', 'Nueva Agencia', 'nueva.terra-saas.com',
        '{"primary":"#0f766e","secondary":"#0369a1","accent":"#ca8a04","mapBackground":"#f8fafc"}',
        '/logos/nueva-logo.svg', 'ventas@nueva-agencia.com', '528112345678');
-- whatsapp: digits with country code (Mexico: 52 + 10 digits); NULL hides the button.
```

Then create its first admin (prints a temporary password; run it again to reset a forgotten one):

```bash
npm run db:admin -- nueva-agencia jefa@nueva-agencia.com "Nombre Apellido"
```

Point the domain to Vercel and it will be served with that brand. No code changes.

## Getting Started

```bash
npm install
cp .env.example .env.local   # adjust DATABASE_URL
npm run db:setup             # needs a running Postgres
npm run dev
```

The development server starts at `http://localhost:3000`. Unknown hosts such as `localhost` use `DEFAULT_TENANT_ID`. In demo mode the **Marca** selector switches tenants (it signs you out, since sessions belong to one tenant).

Checks (the same ones CI runs on every PR, with a Postgres service):

```bash
npm run lint
npm run typecheck
npm test        # integration tests run when DATABASE_URL is set
npm run build
```

### Demo access

With `NEXT_PUBLIC_DEMO=true`, click **Acceso vendedor**, then **Vendedor 1**, **Vendedor 2** or **Admin** under *Modo demo*. The server signs you in as that demo user of the current brand (creating it if missing); no password is shipped to the browser. Use a different one in each browser to test several users at once.

| Tenant                | Sellers               | Admin |
|-----------------------|-----------------------|-------|
| Inmobiliaria Alpha    | `vendedor@alpha.com`, `vendedor2@alpha.com` | `admin.demo@alpha.com` |
| Beta Bienes Raíces    | `vendedor@beta.com`, `vendedor2@beta.com`   | `admin.demo@beta.com` |

Demo mode lets anyone sign in as a seller or admin of the demo brands, so they can read the leads in **/prospectos**. Turn it off before real customers use the form.

To log in with the form instead, set `DEMO_PASSWORD` before running the seed.

## Environment Variables

| Variable             | Description |
|----------------------|-------------|
| `DATABASE_URL`       | Postgres connection string (server only) |
| `DATABASE_POOL_MAX`  | Optional max connections per instance (default 5) |
| `DEFAULT_TENANT_ID`  | Tenant for unregistered hosts (localhost, Vercel previews). Empty = 404 |
| `AUTH_SECRET`        | Secret used to sign session cookies (long random value in prod) |
| `AUTH_COOKIE_SECURE` | Set `false` to test the production build over plain HTTP locally |
| `NEXT_PUBLIC_SUPABASE_URL` | Optional. Supabase project URL, enables live map updates (build-time) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Optional. Supabase public anon/publishable key (never the service role key) |
| `NEXT_PUBLIC_DEMO`   | `true` enables **Modo demo**, the brand selector and demo sellers in the seed (build-time) |
| `DEMO_PASSWORD`      | Optional password for the seeded demo sellers; random if empty |
| `RESEND_API_KEY`     | Optional. Emails each new lead to the brand's `email_contacto` and to the assigned seller |
| `RESEND_FROM`        | Optional sender, e.g. `Terra <avisos@tudominio.com>` (domain verified in Resend). Default `onboarding@resend.dev`, which only delivers to your own Resend account email |
