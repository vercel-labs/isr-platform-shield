# Core App

The main Next.js application that serves blog posts with subdomain support.

## What it does

- Displays blog posts from `lib/data.json`
- Supports custom subdomains for different tenants (routed via `/s/[subdomain]`)
- Shows individual blog post pages
- Provides subdomain-specific landing pages with random posts

## Pages

- `/s/www` - Main landing page (subdomain creation form submits to `POST /api/subdomains`)
- `/s/[subdomain]` - Subdomain-specific page with random posts
- `/s/[subdomain]/[id]` - Individual blog post page
- `/s/www/admin` - Admin dashboard for managing subdomains

> **Why `POST /api/subdomains` instead of a Server Action?** Subdomain creation intentionally uses a dedicated Route Handler (`apps/core/app/api/subdomains/route.ts`) rather than a Next.js Server Action so Shield can keep all page rewrites `GET`/`HEAD`-only and avoid opening a general Server Action dispatch path through the public proxy. See [Core Deployment Protection and Public Writes](/docs/ARCHITECTURE.md#core-deployment-protection-and-public-writes).

## Admin access

The dashboard and `DELETE /api/admin/subdomains` independently require a verified [Passport identity](https://vercel.com/docs/passport/read-identity) from the Core project and an explicitly allowed subject. To enable them, configure Passport on Core, enable Vercel system environment variables, and set `ADMIN_PASSPORT_ISSUER`, `ADMIN_PASSPORT_AUDIENCE` (the expected Core deployment audience for that environment), and `ADMIN_PASSPORT_SUBJECTS` (a comma-separated list of allowed opaque Passport `sub` values). Missing configuration or identity denies access; local development fixtures are not accepted. A non-Passport deployment should leave the admin surface disabled or replace the authorization helper with its own verified identity and admin policy.

The delete handler is intentionally separate from public subdomain creation. Shield does not inject its deployment bypass credential for either admin route. Keeping the admin flow on `www` is a separate routing and identity decision.

## Environment variables

Copy `env.example` to `.env.local`:

- `NEXT_PUBLIC_ROOT_DOMAIN` — public root domain (also read by `@platform/config`)
- `KV_REST_API_URL` — Upstash Redis REST URL (subdomain storage)
- `KV_REST_API_TOKEN` — Upstash Redis REST token

Validation subdomain names come from `packages/config/validation.json`. Domain and deployment URLs are resolved from env vars via `@platform/config`. See [packages/config/README.md](/packages/config/README.md).

`VERCEL_DEPLOYMENT_ID` is injected automatically on Vercel and is only used for debug UI.

## Development

```bash
pnpm dev
```

The core app runs on port 3001 by default.

## Data storage

| Data | Location |
|------|----------|
| Blog posts and authors | `lib/data.json` (static file, no seed step) |
| Tenant subdomains | Upstash Redis (`subdomain:<name>` keys) |

Subdomains can be created through the admin UI at `/s/www/admin` or seeded in bulk for dev and validation.

## Seed subdomains

From the monorepo root:

```bash
pnpm seed
```

This creates the validation tenants (`cool`, `test` by default — names come from `packages/config/validation.json`) plus example tenants `demo` and `acme`.

Requires `apps/core/.env.local` with `KV_REST_API_URL` and `KV_REST_API_TOKEN`. Pass `--force` to overwrite existing entries:

```bash
pnpm seed -- --force
```

Full details: [docs/SEEDING.md](/docs/SEEDING.md).
