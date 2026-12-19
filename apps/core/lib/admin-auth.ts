import { getIdentity } from "@vercel/passport";

export async function adminAccess(headers: Pick<Headers, "get">) {
	const issuer = process.env.ADMIN_PASSPORT_ISSUER?.trim();
	const subjects = process.env.ADMIN_PASSPORT_SUBJECTS?.split(",")
		.map((subject) => subject.trim())
		.filter(Boolean);
	const projectId = process.env.VERCEL_PROJECT_ID;
	const environment = process.env.VERCEL_TARGET_ENV ?? process.env.VERCEL_ENV;
	const audience = process.env.ADMIN_PASSPORT_AUDIENCE?.trim();
	if (!issuer || !audience || !subjects?.length || !projectId || !environment) return 403;

	try {
		const identity = await getIdentity(headers, {
			development: false,
			verifyOptions: { issuer, audience, projectId, environment, requiredClaims: ["exp", "nbf"] },
		});
		if (!identity?.verified || identity.tokenSource === "local") return 401;
		return subjects.includes(identity.subject) ? 200 : 403;
	} catch {
		return 401;
	}
}
