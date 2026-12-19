import { adminAccess } from "@/lib/admin-auth";
import { redis } from "@/lib/redis";

const headers = { "Cache-Control": "private, no-store" };
const protectedNames = new Set(["cool", "nice", "www", "admin", "shield", "core"]);

function error(message: string, status: number) {
	return Response.json({ error: message }, { status, headers });
}

export async function DELETE(request: Request) {
	const access = await adminAccess(request.headers);
	if (access !== 200) return error("Admin access required", access);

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
