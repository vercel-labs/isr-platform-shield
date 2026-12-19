import type { Redirect, Rewrite, Route, VercelConfig } from "@vercel/config/v1";
import { deploymentEnv, routes, matchers } from "@vercel/config/v1";

// Root domain for checking if redirect needed - all apex traffic should go through www.
const rootDomain = deploymentEnv("NEXT_PUBLIC_ROOT_DOMAIN");

// Cache settings and response header to add for relevant routes
const sMaxAge = 120;
const swr = 31556952;
const cacheHeader = {
  "CDN-Cache-Control": `s-maxage=${sMaxAge}, stale-while-revalidate=${swr}`,
};

// Base url for rewrites
const core = deploymentEnv("CORE_HOST");

// Shield rewrite rules
// Some routes need to use the captured subdomain/hostname in their transform while some don't,
// so there are two types of rewrites
const rewrites = {
  withoutCapturedHost: [
    ["/api/shield/(.*)", "/api/$1"], // Shield internal API routes
    ["/_next/(.*)", `https://${core}/_next/$1`], // Next.js assets - no host condition needed
  ],
  withCapturedHost: [
    ["/", `https://${core}/s/$subdomain`], // Root for tenants
    ["/((?!_next/|api/|s/).+)", `https://${core}/s/$subdomain/$1`], // Subdomain path for tenants
  ],
  fallback: [
    ["(.*)", `https://${core}/$1`], // Fallback route for tenants
  ],
};

const target = process.env.VERCEL_TARGET_ENV ?? process.env.VERCEL_ENV;
const useCoreBypass = target === "preview" || target === "production";
const bypassHeader = "x-vercel-protection-bypass";
const bypassCookie = "x-vercel-set-bypass-cookie";
const wwwHost = "^www\\.[^.]+\\.[^.]+$";

function coreBypassRewrite(
  src: string,
  dest: string,
  {
    methods = ["GET", "HEAD"],
    host,
    cache,
  }: {
    methods?: string[];
    host?: string;
    cache?: "tenant" | "no-store";
  } = {},
): Route {
  const route = routes.rewrite(src, dest, {
    requestHeaders: { [bypassHeader]: deploymentEnv("VERCEL_BYPASS_TOKEN") },
    ...(host ? { has: [matchers.host(host)] } : {}),
    ...(cache && {
      responseHeaders: cache === "tenant"
        ? cacheHeader
        : { "Cache-Control": "no-store", "CDN-Cache-Control": "no-store" },
    }),
  }) as Route;

  return {
    ...route,
    methods,
    transforms: [
      // The credential is for this upstream request only, not a browser cookie.
      { type: "request.headers", op: "delete", target: { key: bypassCookie } },
      { type: "request.query", op: "delete", target: { key: bypassCookie } },
      { type: "request.query", op: "delete", target: { key: bypassHeader } },
      ...(route.transforms ?? []),
    ],
  };
}

// Exported project config
export const config: VercelConfig = {
  framework: "nextjs",
  routes: [
    routes.redirect("/:path*", `https://www.${rootDomain}/:path*`, {
      has: [
        matchers.host(rootDomain)
      ],
      permanent: true,
    }) as Redirect,
    // Only public reads and explicitly scoped demo writes get the Core
    // credential. Page POSTs, other APIs, and fallback routes do not.
    ...(useCoreBypass
      ? [
          coreBypassRewrite(
            "/_next/static/((?:[a-zA-Z0-9_~-][a-zA-Z0-9_.~-]*/)*[a-zA-Z0-9_~-][a-zA-Z0-9_.~-]*)",
            `https://${core}/_next/static/$1`,
          ),
          coreBypassRewrite("/favicon.ico", `https://${core}/favicon.ico`),
          coreBypassRewrite(
            "/api/subdomains",
            `https://${core}/api/subdomains`,
            {
              methods: ["POST"],
              host: wwwHost,
            },
          ),
          coreBypassRewrite("/admin", `https://${core}/s/www/admin`, {
            host: wwwHost,
            cache: "no-store",
          }),
          coreBypassRewrite(
            "/api/admin/subdomains",
            `https://${core}/api/admin/subdomains`,
            { methods: ["DELETE"], host: wwwHost, cache: "no-store" },
          ),
          coreBypassRewrite("/", `https://${core}/s/$subdomain`, {
            host: "^(?<subdomain>[a-zA-Z0-9-]+)\\.[^.]+\\.[^.]+$",
            cache: "tenant",
          }),
          coreBypassRewrite(
            "/((?![aA][dD][mM][iI][nN]$)[a-zA-Z0-9-]+)",
            `https://${core}/s/$subdomain/$1`,
            {
              host: "^(?<subdomain>[a-zA-Z0-9-]+)\\.[^.]+\\.[^.]+$",
              cache: "tenant",
            },
          ),
        ]
      : []),
    ...rewrites.withoutCapturedHost.map(
      ([src, dest]) => routes.rewrite(src, dest) as Rewrite,
    ),
    ...rewrites.withCapturedHost.map(
      ([src, dest]) =>
        routes.rewrite(src, dest, {
          has: [
            matchers.host("(?<subdomain>.*)\\.[^\\.]+\\.[^\\.]+") // This captured value is used in the destination URL
          ],
          responseHeaders: { ...cacheHeader },
        }) as Rewrite,
    ),
    ...rewrites.fallback.map(
      ([src, dest]) => routes.rewrite(src, dest) as Rewrite,
    ),
  ],
};
