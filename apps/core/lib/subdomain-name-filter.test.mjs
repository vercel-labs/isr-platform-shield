import assert from "node:assert/strict";
import { test } from "node:test";
import { hasBlockedSubdomainWord } from "./subdomain-name-filter.ts";

test("allows ordinary labels and does not flag embedded substrings", () => {
	for (const label of ["demo-123", "my-workshop", "arsenic-test", "class-project"]) {
		assert.equal(hasBlockedSubdomainWord(label), false, label);
	}
});
