import { describe, expect, it } from "vitest";
import type { Audit } from "../api.ts";
import { sortAudits } from "./audits-table.tsx";

const audit = (
	id: string,
	severity: Audit["severity"],
	status: Audit["status"] = "done",
): Audit => ({
	submission_id: id,
	project: "pdf-toolkit",
	commit: "a".repeat(40),
	round: 1,
	status,
	severity,
	findings: [],
	message: "",
	merged: true,
	created_at: `2026-11-05T0${id}:00:00+00:00`,
});

describe("sortAudits", () => {
	it("puts failed audits first, then the most severe, then the newest", () => {
		const sorted = sortAudits([
			audit("1", "low"),
			audit("2", "none", "error"),
			audit("3", "high"),
			audit("4", "low"),
		]);
		expect(sorted.map((entry) => entry.submission_id)).toEqual(["2", "3", "4", "1"]);
	});
});
