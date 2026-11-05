import { describe, expect, it } from "vitest";
import type { LedgerRecord } from "./api.ts";
import { describeRecord } from "./ledger.ts";

const record = (kind: LedgerRecord["kind"], body: Record<string, unknown>): LedgerRecord => ({
	seq: 0,
	kind,
	round: 1,
	body,
	prev_hash: "",
	hash: "",
	signature: "",
	signer: "",
});

describe("describeRecord", () => {
	it("describes each kind", () => {
		expect(
			describeRecord(
				record("submission", {
					submission_id: "abc",
					project: "pdf-toolkit",
					hotkey: "5F",
					status: "scored",
					submission_score: 0.5,
				}),
			),
		).toBe("Submission abc, pdf-toolkit by 5F: scored, score 0.500");
		expect(
			describeRecord(
				record("submission", { project: "p", hotkey: "h", status: "invalid", code: "MINER_SEAL" }),
			),
		).toBe("Invalid submission, p by h: MINER_SEAL");
		expect(
			describeRecord(
				record("merge", {
					submission_id: "abc",
					project: "p",
					commit: "0123456789",
					criteria: ["a"],
					bugs: [],
				}),
			),
		).toBe("Merged abc into p as 01234567, 1 criteria and 0 bugs");
		expect(describeRecord(record("round", { merged: { p: "abc" } }))).toBe(
			"Round finalized, 1 merges",
		);
		expect(describeRecord(record("control", { action: "pause", target: "p", reason: "x" }))).toBe(
			"Owner control pause p: x",
		);
	});
});
