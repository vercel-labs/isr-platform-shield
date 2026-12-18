# Shield

A caching proxy that provides shielded ISR protection for the Core app during deployments.

## What it does

- Rewrites tenant subdomain requests to Core's `/s/[subdomain]/...` routes via `vercel.ts`
- Sets Shield CDN cache headers on tenant routes (`s-maxage=120`, long `stale-while-revalidate`)
- Exposes `/api/shield/invalidate` to delete Core cache tags and invalidate Shield CDN tags; Vercel rewrites it to the app route `/api/invalidate`

## How it works

When Core deploys, its ISR cache is cleared. Shield's CDN cache is independent and keeps serving responses while Core rebuilds.

1. **Cache protection**: Shield CDN serves cached tenant pages after Core deploys
2. **Rewrites**: Platform routing in `vercel.ts` extracts the subdomain from the host and forwards to Core
3. **Invalidation**: the server-side `/api/shield/invalidate` endpoint deletes the tag on Core first, then invalidates Shield CDN entries for that tag. There is no browser/client cache purge step.

See [architecture](/docs/ARCHITECTURE.md) for request flows and invalidation ordering.

## Environment variables

Copy `env.example` to `.env.local`:

- `CORE_HOST` — hostname of the Core deployment (used by `vercel.ts` rewrites and `@platform/config`)
- `SHIELD_HOST` — hostname of the Shield deployment (used by `@platform/config`)
- `NEXT_PUBLIC_ROOT_DOMAIN` — public root domain (used by `@platform/config`)
- `VERCEL_TOKEN` — only needed for `pnpm deploy:shield`

## Core Deployment Protection

CDN rewrites cannot attach an OIDC token. To authenticate public tenant pages and assets without disabling Core Deployment Protection:

1. In the Core project, create a dedicated [Protection Bypass for Automation secret](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation).
2. In the Shield project, add it as a Secret environment variable named `VERCEL_BYPASS_TOKEN`, scoped to **Preview and Production only**. Keep it out of Development, `.env.local`, and source control. Make sure Shield exposes the Vercel system environment variables so `vercel.ts` can identify the deployment target.
3. Verify `CORE_HOST` points to the intended Core hostname in each environment, then redeploy Shield. On a Preview deployment, verify that an uncached tenant page, a post, and its assets load through Shield while direct requests to protected Core still require authentication.

Shield injects the secret only as an upstream request header on public read routes and `POST /api/subdomains` on `www` (a dedicated Core Route Handler for the homepage subdomain creation form). Page `POST`s do not receive the secret because Next.js App Router dispatches any Server Action ID sent in `Next-Action` on any page `POST`, which would expose admin Server Actions like `deleteSubdomainAction` (see [architecture](/docs/ARCHITECTURE.md#core-deployment-protection-and-public-writes)). The admin, invalidation, and fallback routes do not receive it and still require their own authorization. Do not use this secret to make those routes accessible.

## Development

```bash
pnpm dev
```

The Shield app runs on port 3000 by default. Local dev does not fully replicate platform rewrites; use deployed URLs for cache and routing validation.
