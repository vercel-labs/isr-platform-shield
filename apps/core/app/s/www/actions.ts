"use server";

import { redis } from "@/lib/redis";
import { revalidatePath } from "next/cache";

export async function deleteSubdomainAction(
	prevState: any,
	formData: FormData,
) {
	const subdomain = formData.get("subdomain");

	if (["cool", "nice"].includes(subdomain as string)) {
		return { success: "Unable to delete domain", error: "This domain is reserved for operational purposes" };
	}

	await redis.del(`subdomain:${subdomain}`);
	revalidatePath("/admin");
	return { success: "Domain deleted successfully" };
}
