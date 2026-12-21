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

Shield injects the secret only on public read routes and the dedicated demo endpoints on `www`: `GET`/`HEAD /admin`, `POST /api/subdomains`, and `DELETE /api/admin/subdomains`. Management responses are uncached. Any visitor may delete a non-reserved demo subdomain. No page `POST`, invalidation endpoint, or catch-all rewrite receives the secret. See [architecture](/docs/ARCHITECTURE.md#core-deployment-protection-and-public-writes).

## Firewall rules

[`firewall-rules.json`](./firewall-rules.json) defines the two project-level WAF rate limits for the public create and delete routes. From the repository root, with the Vercel CLI signed in, supply the owning team slug and **Shield** project ID (not Core’s):

```sh
pnpm firewall:shield --scope "$SHIELD_TEAM_SLUG" --project "$SHIELD_PROJECT_ID"
pnpm firewall:shield --scope "$SHIELD_TEAM_SLUG" --project "$SHIELD_PROJECT_ID" --stage
```

The first command is read-only. The second adds missing rules or updates matching rules by ID, skips unchanged rules, and displays the draft diff. It refuses to stage over an existing draft or ambiguous rule match. The script pins a CLI version that supports `rules update --data` and never publishes. If staging is interrupted, review the draft before retrying.

Once you’ve reviewed the **entire** draft and confirmed it contains only intended changes, publish it separately in the dashboard or with the [Firewall CLI](https://vercel.com/docs/cli/firewall):

```sh
pnpm dlx vercel@69.6.1 firewall publish --scope "$SHIELD_TEAM_SLUG" --project "$SHIELD_PROJECT_ID"
```

This is separate from deploying the app. Other Firewall rules and settings aren’t managed by this script.

## Development

```bash
pnpm dev
```

The Shield app runs on port 3000 by default. Local dev does not fully replicate platform rewrites; use deployed URLs for cache and routing validation.
