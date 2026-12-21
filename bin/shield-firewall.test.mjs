import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { reconcile } from "./shield-firewall.mjs";

const desired = JSON.parse(readFileSync(new URL("../apps/shield/firewall-rules.json", import.meta.url), "utf8"));
const target = { scope: "demo-team", project: "prj_demo" };
function cli(activeRules, draft = null) {
	const calls = [];
	return {
		calls,
		run(args) {
			calls.push(args);
			return args[0] === "api" ? JSON.stringify({ active: { rules: activeRules, firewallEnabled: true }, draft }) : "";
		},
	};
}
const silent = () => {};

test("a plan never stages or publishes", () => {
	const { run, calls } = cli([]);
	reconcile(target, run, silent);
	assert.equal(calls.length, 1);
	const url = new URL(calls[0][1], "https://api.vercel.com");
	assert.equal(url.searchParams.get("projectId"), target.project);
	assert.equal(url.searchParams.get("slug"), target.scope);
});

test("staging adds missing rules and updates an existing rule by ID, without publishing", () => {
	const existing = { ...structuredClone(desired[0]), id: "rule_existing" };
	existing.action.mitigate.rateLimit.limit = 12;
	const { run, calls } = cli([existing]);
	reconcile({ ...target, stage: true }, run, silent);
	assert.deepEqual(calls.slice(1).map((args) => args.slice(0, 3)), [
		["firewall", "rules", "update"], ["firewall", "rules", "add"], ["firewall", "diff", "--scope"],
	]);
	assert.equal(calls[1][3], existing.id);
	for (const [index, rule] of desired.entries()) {
		const args = calls[index + 1];
		assert.deepEqual(JSON.parse(args[args.indexOf("--data") + 1]), rule);
		assert.deepEqual(args.slice(-4), ["--scope", target.scope, "--project", target.project]);
	}
});

test("already-matching rules are left alone regardless of condition order", () => {
	const live = desired.map((rule, index) => {
		const value = { ...structuredClone(rule), id: `rule_${index}` };
		value.conditionGroup[0].conditions.reverse();
		value.conditionGroup[0].conditions[0].neg = false;
		return value;
	});
	const { run, calls } = cli(live);
	reconcile({ ...target, stage: true }, run, silent);
	assert.equal(calls.length, 1);
});

test("staging stops before writes on an existing draft or a duplicate matcher", () => {
	for (const [active, draft, message] of [
		[[], { rules: [] }, /already has a Firewall draft/],
		[[{ ...desired[0], name: "Different rule" }], null, /overlapping rules/],
	]) {
		const { run, calls } = cli(active, draft);
		assert.throws(() => reconcile({ ...target, stage: true }, run, silent), message);
		assert.equal(calls.length, 1);
	}
});
