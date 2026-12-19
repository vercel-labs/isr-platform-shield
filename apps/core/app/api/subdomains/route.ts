/**
 * Dedicated Route Handler for public subdomain creation.
 *
 * Intentionally NOT a Next.js Server Action: in App Router, any page route that
 * accepts POST can dispatch any Server Action ID sent in the `Next-Action`
 * header (including admin actions like `deleteSubdomainAction`). Keeping all
 * Shield page rewrites GET/HEAD-only and authenticating only `POST /api/subdomains`
 * prevents unauthenticated callers from reaching other Core Server Actions
 * through Shield's Deployment Protection bypass header.
 *
 * See docs/ARCHITECTURE.md ("Why public writes use a Route Handler instead of a Server Action").
 */
import { config } from "@platform/config";
import { NextRequest, NextResponse } from "next/server";
import { redis } from "@/lib/redis";
import { hasBlockedSubdomainWord } from "@/lib/subdomain-name-filter";
import { isValidIcon } from "@/lib/subdomains";

const RESERVED_SUBDOMAINS = new Set(["www", "admin", "shield", "core"]);
const SUBDOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function isAllowedOrigin(origin: string | null): boolean {
	if (!origin) {
		return true;
	}

	const allowedOrigins = new Set([
		`https://${config.rootDomain}`,
		`https://www.${config.rootDomain}`,
	]);

	if (process.env.NODE_ENV !== "production") {
		allowedOrigins.add("http://localhost:3000");
		allowedOrigins.add("http://localhost:3001");
		allowedOrigins.add("http://127.0.0.1:3000");
		allowedOrigins.add("http://127.0.0.1:3001");
	}

	return allowedOrigins.has(origin);
}

export async function POST(req: NextRequest) {
	if (!isAllowedOrigin(req.headers.get("origin"))) {
		return NextResponse.json(
			{ error: "Forbidden origin" },
			{ status: 403, headers: { "Cache-Control": "no-store" } },
		);
	}

	const contentType = req.headers.get("content-type")?.toLowerCase() ?? "";
	if (!contentType.includes("application/json")) {
		return NextResponse.json(
			{ error: "Content-Type must be application/json" },
			{ status: 415, headers: { "Cache-Control": "no-store" } },
		);
	}

	let body: unknown;
	try {
		body = await req.json();
	} catch {
		return NextResponse.json(
			{ error: "Invalid JSON payload" },
			{ status: 400, headers: { "Cache-Control": "no-store" } },
		);
	}

	const { subdomain, icon } =
		typeof body === "object" && body !== null
			? (body as { subdomain?: unknown; icon?: unknown })
			: {};

	if (
		typeof subdomain !== "string" ||
		typeof icon !== "string" ||
		!subdomain ||
		!icon
	) {
		return NextResponse.json(
			{ error: "Subdomain and icon are required" },
			{ status: 400, headers: { "Cache-Control": "no-store" } },
		);
	}

	if (RESERVED_SUBDOMAINS.has(subdomain.toLowerCase())) {
		return NextResponse.json(
			{ error: "This subdomain is reserved for operational purposes" },
			{ status: 400, headers: { "Cache-Control": "no-store" } },
		);
	}

	if (!isValidIcon(icon)) {
		return NextResponse.json(
			{ error: "Please enter a valid emoji (maximum 10 characters)" },
			{ status: 400, headers: { "Cache-Control": "no-store" } },
		);
	}

	if (!SUBDOMAIN_PATTERN.test(subdomain)) {
		return NextResponse.json(
			{
				error:
					"Subdomain can only have lowercase letters, numbers, and hyphens, cannot start or end with a hyphen, and must be 63 characters or fewer.",
			},
			{ status: 400, headers: { "Cache-Control": "no-store" } },
		);
	}

	if (hasBlockedSubdomainWord(subdomain)) {
		return NextResponse.json(
			{ error: "Please choose a different subdomain name." },
			{ status: 400, headers: { "Cache-Control": "no-store" } },
		);
	}

	try {
		const created = await redis.set(
			`subdomain:${subdomain}`,
			{
				emoji: icon,
				createdAt: Date.now(),
			},
			{ nx: true },
		);

		if (!created) {
			return NextResponse.json(
				{ error: "This subdomain is already taken" },
				{ status: 409, headers: { "Cache-Control": "no-store" } },
			);
		}

		return NextResponse.json(
			{
				success: true,
				subdomain,
				url: `https://${subdomain}.${config.rootDomain}`,
			},
			{ status: 201, headers: { "Cache-Control": "no-store" } },
		);
	} catch (error) {
		console.error("Subdomain creation error:", error);
		return NextResponse.json(
			{ error: "Failed to create subdomain" },
			{ status: 500, headers: { "Cache-Control": "no-store" } },
		);
	}
}
