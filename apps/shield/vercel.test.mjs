import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

const bypassHeader = "x-vercel-protection-bypass";
const bypassCookie = "x-vercel-set-bypass-cookie";

function loadRoutes(env = {}) {
  const { stdout, stderr, status } = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", 'import { config } from "./vercel.ts"; console.log(JSON.stringify(config.routes));'],
    { cwd: new URL(".", import.meta.url), env, encoding: "utf8" },
  );
  assert.equal(status, 0, stderr);
  return JSON.parse(stdout);
}

function credentialedRoutes(routes) {
  return routes.filter((route) => route.transforms?.some(
    (transform) => transform.target.key === bypassHeader && transform.op === "set",
  ));
}

for (const target of ["preview", "production"]) {
  test(`${target}: only public reads and explicit demo writes get the upstream secret`, () => {
    const rules = credentialedRoutes(loadRoutes({ VERCEL_TARGET_ENV: target }));
    assert.equal(rules.length, 7);
    const matches = (pathname, method = "GET") =>
      rules.filter((rule) => rule.methods.includes(method) && new RegExp(rule.src).test(pathname));

    for (const path of ["/", "/1", "/favicon.ico", "/_next/static/chunks/main.js"]) {
      assert.equal(matches(path, "GET").length, 1, path);
      assert.equal(matches(path, "HEAD").length, 1, path);
      assert.equal(matches(path, "POST").length, 0, path);
    }
    for (const path of ["/Admin", "/admin/", "/api/delete", "/api/shield/invalidate", "/s/www/admin", "/_next/image"]) {
      assert.equal(matches(path, "GET").length, 0, path);
      assert.equal(matches(path, "POST").length, 0, path);
    }

    assert.equal(matches("/api/subdomains", "GET").length, 0);
    assert.equal(matches("/api/subdomains", "HEAD").length, 0);
    const postSubdomains = matches("/api/subdomains", "POST");
    assert.equal(postSubdomains.length, 1);
    assert.deepEqual(postSubdomains[0].methods, ["POST"]);
    assert.equal(postSubdomains[0].dest, "https://$CORE_HOST/api/subdomains");
    const hostRegex = new RegExp(postSubdomains[0].has[0].value);
    assert.ok(hostRegex.test("www.high-performance-platform.com"));
    assert.ok(!hostRegex.test("cool.high-performance-platform.com"));
    assert.ok(!hostRegex.test("high-performance-platform.com"));
    assert.ok(!postSubdomains[0].transforms.some(({ type, target }) =>
      type === "response.headers" && target.key === "CDN-Cache-Control"));

    const www = "www.high-performance-platform.com";
    const tenant = "cool.high-performance-platform.com";
    const matchesOnHost = (path, method, host) => matches(path, method).filter((rule) =>
      (rule.has ?? []).every((condition) => condition.type === "host" && new RegExp(condition.value).test(host)),
    );
    for (const [path, method, dest] of [
      ["/admin", "GET", "https://$CORE_HOST/s/www/admin"],
      ["/admin", "HEAD", "https://$CORE_HOST/s/www/admin"],
      ["/api/admin/subdomains", "DELETE", "https://$CORE_HOST/api/admin/subdomains"],
    ]) {
      const [rule, ...others] = matchesOnHost(path, method, www);
      assert.equal(others.length, 0);
      assert.equal(rule.dest, dest);
      for (const header of ["Cache-Control", "CDN-Cache-Control"]) {
        assert.ok(rule.transforms.some(({ type, target, args }) =>
          type === "response.headers" && target.key === header && args === "no-store"));
      }
      assert.equal(matchesOnHost(path, method, tenant).length, 0);
    }
    for (const [path, method] of [
      ["/", "POST"], ["/admin", "POST"], ["/admin", "DELETE"],
      ["/api/admin/subdomains", "GET"], ["/api/admin/subdomains", "POST"],
      ["/api/admin/subdomains/extra", "DELETE"], ["/api/delete", "DELETE"],
    ]) {
      assert.equal(matchesOnHost(path, method, www).length, 0);
    }

    for (const rule of rules) {
      assert.ok(rule.dest.startsWith("https://$CORE_HOST/"));
      assert.deepEqual(rule.transforms.find(({ op, target }) => op === "set" && target.key === bypassHeader), {
        type: "request.headers", op: "set", target: { key: bypassHeader },
        args: "$VERCEL_BYPASS_TOKEN", env: ["VERCEL_BYPASS_TOKEN"],
      });
      for (const type of ["request.headers", "request.query"]) {
        assert.ok(rule.transforms.some(({ op, target, type: scope }) =>
          op === "delete" && target.key === bypassCookie && scope === type));
      }
    }
    for (const path of ["/", "/1"]) {
      assert.ok(matches(path, "GET")[0].transforms.some(({ type, target, args }) =>
        type === "response.headers" && target.key === "CDN-Cache-Control" &&
        args === "s-maxage=120, stale-while-revalidate=31556952"));
    }
  });
}

test("local, development, and custom environments do not reference the secret", () => {
  for (const env of [{}, { VERCEL_ENV: "development" }, { VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "staging" }]) {
    assert.ok(!JSON.stringify(loadRoutes(env)).includes("VERCEL_BYPASS_TOKEN"));
  }
});
