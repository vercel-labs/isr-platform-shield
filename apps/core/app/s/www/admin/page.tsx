import { config } from "@platform/config";
import { adminAccess } from "@/lib/admin-auth";
import { getAllSubdomains } from "@/lib/subdomains";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { AdminDashboard } from "./dashboard";

export const metadata: Metadata = {
	title: `Admin Dashboard | ${config.rootDomain}`,
	description: `Manage subdomains for ${config.rootDomain}`,
};

export default async function AdminPage() {
	if ((await adminAccess(await headers())) !== 200) notFound();
	const tenants = await getAllSubdomains();

	return (
		<div className="min-h-screen p-4 md:p-8">
			<span className="hidden" aria-hidden="true">
				$validator_admin_page$
			</span>
			<AdminDashboard tenants={tenants} rootDomain={config.rootDomain} />
		</div>
	);
}
