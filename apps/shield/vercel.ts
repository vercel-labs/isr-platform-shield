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

function coreBypassRewrite(
  src: string,
  dest: string,
  {
    methods = ["GET", "HEAD"],
    host,
    cache = false,
  }: {
    methods?: string[];
    host?: string;
    cache?: boolean;
  } = {},
): Route {
  const route = routes.rewrite(src, dest, {
    requestHeaders: { [bypassHeader]: deploymentEnv("VERCEL_BYPASS_TOKEN") },
    ...(host ? { has: [matchers.host(host)] } : {}),
    ...(cache ? { responseHeaders: cacheHeader } : {}),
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
    // Only public reads and the dedicated www POST /api/subdomains Route
    // Handler get the Core credential. Keep all page POSTs (which can
    // dispatch Next.js Server Actions), admin, other APIs, and the catch-all
    // without an injected credential.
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
              host: "^www\\.[^.]+\\.[^.]+$",
            },
          ),
          coreBypassRewrite("/", `https://${core}/s/$subdomain`, {
            host: "^(?<subdomain>[a-zA-Z0-9-]+)\\.[^.]+\\.[^.]+$",
            cache: true,
          }),
          coreBypassRewrite(
            "/((?![aA][dD][mM][iI][nN]$)[a-zA-Z0-9-]+)",
            `https://${core}/s/$subdomain/$1`,
            {
              host: "^(?<subdomain>[a-zA-Z0-9-]+)\\.[^.]+\\.[^.]+$",
              cache: true,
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
