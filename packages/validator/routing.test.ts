import { randomUUID } from "node:crypto";
import { config, urls } from "@platform/config";
import { requestPage } from "./util";

describe("Routing", () => {
	test("should load homepage", async () => {
		const response = await requestPage(urls.homepage);
		expect(response.status).toBe(200);

		const html = await response.text();
		expect(html).toContain("$validator_home_page$");
	});

	test("should load subdomain page", async () => {
		const response = await requestPage(urls.primarySubdomain);
		expect(response.status).toBe(200);

		const html = await response.text();
		expect(html).toContain("$validator_subdomain_page$");
		expect(html).toContain(config.subdomains.primary);
	});

	test("should load post page", async () => {
		const response = await requestPage(urls.primaryPost);
		expect(response.status).toBe(200);

		const html = await response.text();
		expect(html).toContain("$validator_post_page$");
	});

	test("should serve the uncached admin page on www without a redirect", async () => {
		const response = await fetch(urls.admin, { redirect: "manual" });
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toMatch(/\bno-store\b/i);
		expect(response.headers.get("x-vercel-cache")).not.toBe("HIT");

		const html = await response.text();
		expect(html).toContain("$validator_admin_page$");
	});

	test("should require authentication for direct Core admin access", async () => {
		const coreAdmin = new URL("/s/www/admin", config.coreUrl);
		const response = await fetch(coreAdmin, { redirect: "manual" });
		if ([401, 403].includes(response.status)) return;

		expect([302, 303, 307]).toContain(response.status);
		const location = response.headers.get("location");
		expect(location).toBeTruthy();
		expect(new URL(location!, coreAdmin).origin).not.toBe(coreAdmin.origin);
	});

	const writeTest = process.env.VALIDATOR_ALLOW_WRITES === "1" ? test : test.skip;
	writeTest("should create, serve, and clean up one disposable tenant through Shield", async () => {
		if (!process.env.NEXT_PUBLIC_ROOT_DOMAIN?.trim()) {
			throw new Error("Set NEXT_PUBLIC_ROOT_DOMAIN explicitly before running write checks");
		}

		const subdomain = `validator-${randomUUID().replace(/-/g, "")}`;
		const tenantUrl = `https://${subdomain}.${config.rootDomain}`;
		const createUrl = new URL("/api/subdomains", urls.homepage);
		const deleteUrl = new URL("/api/admin/subdomains", urls.homepage);
		const headers = { "Content-Type": "application/json", Origin: createUrl.origin };
		const created = await fetch(createUrl, {
			method: "POST",
			headers,
			body: JSON.stringify({ subdomain, icon: "🚀" }),
			redirect: "manual",
			signal: AbortSignal.timeout(5_000),
		});
		// Don't delete after a conflict or another unconfirmed create.
		expect(created.status).toBe(201);
		try {
			expect(await created.json()).toMatchObject({ url: tenantUrl });
			const tenant = await fetch(tenantUrl, { redirect: "manual", signal: AbortSignal.timeout(5_000) });
			expect(tenant.status).toBe(200);
			const html = await tenant.text();
			expect(html).toContain("$validator_subdomain_page$");
			expect(html).toContain(new URL(tenantUrl).hostname);
			expect(html).toContain("🚀");
		} finally {
			const deleted = await fetch(deleteUrl, {
				method: "DELETE",
				headers,
				body: JSON.stringify({ subdomain }),
				redirect: "manual",
				signal: AbortSignal.timeout(5_000),
			});
			if (deleted.status !== 204) {
				throw new Error(`Cleanup of ${subdomain} failed: HTTP ${deleted.status}`);
			}
		}
		const dashboard = await fetch(urls.admin, { redirect: "manual", signal: AbortSignal.timeout(5_000) });
		expect(dashboard.status).toBe(200);
		expect(await dashboard.text()).not.toContain(subdomain);
	}, 25_000);

	test("should show 404 page for non-existent subdomain", async () => {
		const response = await requestPage(config.altDomain ? urls.nonexistentSubdomain : `https://nonexistent-xyz-12345.${config.rootDomain}/`);
		const html = await response.text();
		expect(html.toLowerCase()).toContain("not found");
	});

	test("should show 404 page for non-existent blog post ID", async () => {
		const response = await requestPage(config.altDomain ? urls.altPrimaryMissingPost : new URL("/99999", urls.primarySubdomain).href);
		const html = await response.text();
		expect(html.toLowerCase()).toContain("not found");
	});

	test("should show 404 page for invalid blog post ID format", async () => {
		const response = await requestPage(config.altDomain ? urls.altPrimaryInvalidPost : new URL("/abc", urls.primarySubdomain).href);
		const html = await response.text();
		expect(html.toLowerCase()).toContain("not found");
	});
});
