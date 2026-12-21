import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";

const cliVersion = "69.6.1";
const rules = JSON.parse(readFileSync(new URL("../apps/shield/firewall-rules.json", import.meta.url), "utf8"));

function canonical(value) {
	if (Array.isArray(value)) return value.map(canonical);
	if (!value || typeof value !== "object") return value;
	return Object.fromEntries(Object.keys(value).sort()
		.filter((key) => value[key] != null && !(key === "neg" && value[key] === false))
		.map((key) => [key, canonical(value[key])]));
}

function matcher(rule) {
	return JSON.stringify(rule.conditionGroup.map(({ conditions }) =>
		conditions.map((condition) => JSON.stringify(canonical(condition))).sort(),
	).map((group) => JSON.stringify(group)).sort());
}

export function reconcile({ scope, project, stage = false }, run, log = console.log) {
	if (!/^[a-z0-9][a-z0-9-]*$/.test(scope ?? "") || !/^prj_[a-zA-Z0-9]+$/.test(project ?? "")) {
		throw new Error("Provide --scope <team-slug> and --project <Shield project ID (prj_...)>.");
	}

	const query = new URLSearchParams({ slug: scope, projectId: project });
	const { active, draft } = JSON.parse(run(["api", `/v1/security/firewall/config?${query}`, "--scope", scope]));
	if (!Array.isArray(active?.rules) || !(draft === null || Array.isArray(draft?.rules))) {
		throw new Error("Unexpected Firewall API response; no changes staged.");
	}
	if (active.firewallEnabled !== true) throw new Error("The target Firewall is disabled; no changes staged.");
	if (stage && draft) throw new Error("The project already has a Firewall draft. Review it before staging anything else.");
	if (draft) log("A Firewall draft already exists; this plan compares against the active rules only.");

	const plan = rules.map((desired) => {
		const selector = matcher(desired);
		const sameName = active.rules.filter((rule) => rule.name === desired.name);
		if (sameName.length > 1 || active.rules.some((rule) => rule.name !== desired.name && matcher(rule) === selector)) {
			throw new Error(`Check for overlapping rules for '${desired.name}'; no changes staged.`);
		}
		const [current] = sameName;
		if (!current) return { desired, operation: "add" };
		if (!current.id || matcher(current) !== selector) {
			throw new Error(`'${desired.name}' has a different matcher or no ID; no changes staged.`);
		}
		const rateLimit = current.action?.mitigate?.rateLimit;
		const expected = desired.action.mitigate.rateLimit;
		const sameLimit = rateLimit?.algo === expected.algo && rateLimit?.action === expected.action &&
			rateLimit?.limit === expected.limit && rateLimit?.window === expected.window &&
			JSON.stringify(rateLimit?.keys) === JSON.stringify(expected.keys);
		const operation = current.active && current.action?.mitigate?.action === "rate_limit" && sameLimit ? "keep" : "update";
		return { desired, operation, id: current.id };
	});

	for (const { desired, operation } of plan) log(`${operation}: ${desired.name}`);
	if (!stage) return;
	const target = ["--scope", scope, "--project", project];
	let changed = false;
	for (const { desired, operation, id } of plan) {
		if (operation === "keep") continue;
		run(["firewall", "rules", operation, ...(id ? [id] : []), "--data", JSON.stringify(desired), "--yes", ...target]);
		changed = true;
	}
	if (changed) {
		log(run(["firewall", "diff", ...target]));
		log("Staged only. Review the entire draft before publishing it separately.");
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const { values } = parseArgs({ options: {
			scope: { type: "string" }, project: { type: "string" }, stage: { type: "boolean" },
		} });
		reconcile(values, (args) => execFileSync("pnpm", ["dlx", `vercel@${cliVersion}`, ...args, "--non-interactive"], {
			encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], timeout: 90_000,
		}));
	} catch (error) {
		console.error(error.message);
		console.error("If staging had started, inspect the Firewall draft before retrying. Nothing was published by this script.");
		process.exitCode = 1;
	}
}
