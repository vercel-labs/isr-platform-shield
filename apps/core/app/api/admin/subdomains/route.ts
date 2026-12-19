import { config } from "@platform/config";
import { redis } from "@/lib/redis";

const headers = { "Cache-Control": "private, no-store" };
const protectedNames = new Set([
	"www",
	"admin",
	"shield",
	"core",
	config.subdomains.primary,
	config.subdomains.secondary,
]);

function error(message: string, status: number) {
	return Response.json({ error: message }, { status, headers });
}

export async function DELETE(request: Request) {
	// Demo subdomains are shared: any visitor may delete a non-reserved name.
	const fetchSite = request.headers.get("sec-fetch-site");
	if (fetchSite && fetchSite !== "same-origin") return error("Forbidden origin", 403);
	const mediaType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
	if (mediaType !== "application/json") return error("Expected application/json", 415);

	const body: unknown = await request.json().catch(() => null);
	const subdomain = body && typeof body === "object" && "subdomain" in body ? body.subdomain : null;
	if (typeof subdomain !== "string" || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain)) {
		return error("Invalid subdomain", 400);
	}
	if (protectedNames.has(subdomain)) return error("This subdomain is reserved", 403);

	try {
		const deleted = await redis.del(`subdomain:${subdomain}`);
		if (!deleted) return error("Subdomain not found", 404);
		return new Response(null, { status: 204, headers });
	} catch {
		return error("Unable to delete subdomain", 500);
	}
}
