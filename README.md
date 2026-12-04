# Terra — GIS White-Label Sales Management Platform

A multi-tenant, white-label SaaS platform for real estate agencies to manage lot and subdivision sales through interactive GIS maps. Terra enables property developers and brokers to display available lots, track sales status, and capture leads — all fully customizable per agency brand.

## Features

- **Interactive GIS Map** — SVG-based map with drag, pan, pinch-to-zoom, and mouse-wheel zoom. Polygons are color-coded by status (available, under visit, reserved, sold).
- **KMZ/KML Parsing** — Reference KMZ/KML files in `/public`; the parser unzips KMZ archives, reads the placemarks and computes area, perimeter and side lengths from the polygon geometry (closing point removed). Status and price per m² are read from the description when present. Uploading KMZ from an admin panel is planned (Sprint 4).
- **White-Label Tenant System** — Centralized `tenant.ts` configuration file. Each agency gets its own color theme, logo, favicon, contact email, and default map coordinates.
- **Dynamic Theming** — Tailwind CSS color tokens (`primary`, `secondary`, `accent`, `map-bg`) are bound to CSS custom properties and injected at runtime via `TenantProvider`. Changing a tenant instantly updates the entire UI.
- **Role-Based Access** — Real session-based auth (signed HTTP-only cookie). Authenticated agents see a state selector to update lot status. Visitors see a lead capture form that sends inquiries to the agency's configured email.
- **Persistent Status** — Lot status is persisted to a local SQLite file and mirrored to a browser cache. This is not suitable for serverless hosting yet; the move to Postgres (Supabase) is planned for Sprint 1.
- **Configurable Visit Timer** — `en_visita` lots auto-release back to `libre` after a configurable timeout (default 30 min, editable via env). For now the timer runs in the seller's browser; server-side expiry is planned for Sprint 2.
- **Multi-Project Support** — Dropdown menu to switch between projects (subdivisions), each with its own KMZ data and geographic bounds.

## Tech Stack

| Layer        | Technology                                   |
|-------------|---------------------------------------------|
| Framework   | Next.js 16 (App Router)                     |
| Language    | TypeScript                                  |
| Styling     | Tailwind CSS + CSS Custom Properties        |
| Map         | Custom SVG renderer (no external map SDK)   |
| Data Layer  | KML/KMZ parser (JSZip) + SQLite + local cache |
| Auth        | Session cookie (HMAC-signed) + scrypt passwords, tenant-scoped |
| State       | React Context + Hooks                       |

## Project Structure

```
src/
├── app/               # Next.js App Router pages, API routes & layout
│   ├── api/
│   │   ├── terrenos/      # GET proyectos + PATCH estado (protegido)
│   │   └── auth/          # login / logout / me (sesión por cookie)
│   ├── globals.css    # CSS variables (fallback values)
│   ├── icon.svg       # Favicon de la marca por defecto
│   ├── layout.tsx     # Root layout with TenantProvider
│   └── page.tsx       # Main map page
├── components/        # UI components
│   ├── Header.tsx     # Sticky header: proyecto, marca, acceso vendedor
│   ├── MapContainer.tsx   # SVG map with pan/zoom/click interactions
│   ├── TerrainSidebar.tsx # Slide-out sidebar with lot details
│   └── ContactForm.tsx    # Visitor lead capture form
├── config/
│   └── tenant.ts      # Tenant definitions (brand, theme, contacts)
├── hooks/
│   ├── useProjects.ts # Project state, KMZ fetching & status persistence
│   └── useAuth.ts     # Client-side session state (login/logout/me)
├── lib/
│   ├── TenantProvider.tsx  # Runtime theme injection context
│   ├── auth.ts             # scrypt hashing + signed session cookies
│   ├── db.ts               # SQLite (proyectos, terrenos, usuarios)
│   ├── estadosStore.ts     # Local cache (localStorage) para el demo
│   ├── kmlParser.ts        # KML/KMZ parser → Terreno[]
│   └── mockData.ts         # Sample subdivisions & lots
└── types/
    └── index.ts       # TypeScript interfaces
```

## Adding a New Tenant

Edit `src/config/tenant.ts` and add an entry:

```ts
'new-agency': {
  id: 'new-agency',
  companyName: 'New Agency',
  domain: 'new.terra-saas.com',
  assets: {
    logoUrl: '/logos/new-logo.svg',
  },
  theme: {
    primary: '#your-hex',
    secondary: '#your-hex',
    accent: '#your-hex',
    mapBackground: '#your-hex',
  },
  contactFormEmail: 'leads@new-agency.com',
  mapSettings: {
    lat: 25.0,
    lng: -100.0,
    defaultZoom: 15,
  },
}
```

No component modifications required.

## Getting Started

```bash
npm install
npm run dev
```

Checks (the same ones CI runs on every PR):

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

The development server starts at `http://localhost:3000`. The default tenant is `inmobiliaria-alpha`. To switch tenants in development, update `NEXT_PUBLIC_TENANT_ID` in `.env.local`.

### Demo credentials

With `NEXT_PUBLIC_DEMO=true` (see `.env.example`), click **Acceso vendedor** in the header, then **Modo demo**. The server signs you in as the demo seller of the current brand; no password is shipped to the browser.

| Tenant                | Email                 |
|-----------------------|-----------------------|
| Inmobiliaria Alpha    | `vendedor@alpha.com`  |
| Beta Bienes Raíces    | `vendedor@beta.com`   |

To log in with the form instead, set `DEMO_PASSWORD` before the database is first seeded. Demo users are only seeded in demo mode.

You can also switch brands from the **Marca** dropdown in the header to see the white-label theming change live.

## Environment Variables

| Variable                         | Description                                            |
|----------------------------------|--------------------------------------------------------|
| `NEXT_PUBLIC_TENANT_ID`          | Default tenant ID for local development                |
| `NEXT_PUBLIC_MAP_DATA_URL`       | URL to the default KML/KMZ or GeoJSON                  |
| `NEXT_PUBLIC_VISITA_TIMEOUT_MIN` | Minutes before an `en_visita` lot auto-releases (`0` disables) |
| `AUTH_SECRET`                    | Secret used to sign session cookies (long random value in prod) |
| `AUTH_COOKIE_SECURE`             | Set `false` to test the production build over plain HTTP locally (default `true` in prod) |
| `NEXT_PUBLIC_DEMO`               | `true` enables the **Modo demo** button and seeds demo sellers (build-time) |
| `DEMO_PASSWORD`                  | Optional password for the seeded demo sellers; random if empty |
