import { describe, expect, it } from "vitest";
import type { OwnerMerge } from "../api.ts";
import { ownerMergeOutcome } from "./owner-merges-table.tsx";

const merge = (changes: Partial<OwnerMerge>): OwnerMerge => ({
	id: 1,
	project: "pdf-toolkit",
	status: "merged",
	reason: "foundation",
	message: "",
	commit: "a".repeat(40),
	recorded: true,
	criteria: [],
	bugs: [],
	reopened_criteria: [],
	reopened_bugs: [],
	created_at: "2026-11-26T10:00:00+00:00",
	...changes,
});

describe("ownerMergeOutcome", () => {
	it("lists what main meets and no longer meets once the merge is recorded", () => {
		const recorded = merge({
			criteria: ["pdf.merge.add", "pdf.merge.invalid"],
			reopened_bugs: ["b"],
		});
		expect(ownerMergeOutcome(recorded)).toEqual([
			"Criteria met: pdf.merge.add, pdf.merge.invalid",
			"Bugs open again: b",
		]);
		expect(ownerMergeOutcome(merge({}))).toEqual(["No criterion or bug changed."]);
	});

	it("says why a merge was refused and what a merged one still waits for", () => {
		const refused = merge({ status: "refused", recorded: false, message: "MINER_SCOPE: docs/a" });
		expect(ownerMergeOutcome(refused)).toEqual(["MINER_SCOPE: docs/a"]);
		expect(ownerMergeOutcome(merge({ recorded: false }))).toEqual([
			"Waiting for what main's validation tests say of it.",
		]);
		expect(ownerMergeOutcome(merge({ status: "queued", recorded: false }))).toEqual([]);
	});
});
