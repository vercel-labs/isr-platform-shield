import assert from "node:assert/strict";
import { test } from "node:test";
import { hasBlockedSubdomainWord } from "./subdomain-name-filter.ts";

test("blocks listed words as whole labels or hyphen-separated segments", () => {
	for (const label of ["fuck", "my-shit-demo", "shit-demo", "demo-shit"]) {
		assert.equal(hasBlockedSubdomainWord(label), true, label);
	}
});

test("does not block ordinary names or innocent substrings", () => {
	for (const label of ["demo-123", "my-workshop", "scunthorpe", "shittim"]) {
		assert.equal(hasBlockedSubdomainWord(label), false, label);
	}
});
