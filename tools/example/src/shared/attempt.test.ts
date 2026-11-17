import { describe, expect, it, vi } from "vitest";
import { attempt } from "./attempt.ts";

describe("attempt", () => {
	it("clears the last message and reports nothing more when the action succeeds", async () => {
		const report = vi.fn();
		await attempt(async () => {}, report);
		expect(report.mock.calls).toEqual([[null]]);
	});

	it("reports the message of a failure instead of rejecting", async () => {
		const report = vi.fn();
		await attempt(() => Promise.reject(new Error("Scratch storage quota exceeded")), report);
		expect(report.mock.calls).toEqual([[null], ["Scratch storage quota exceeded"]]);
	});

	it("reports a general message when the failure is not an error", async () => {
		const report = vi.fn();
		await attempt(() => Promise.reject("offline"), report);
		expect(report.mock.calls).toEqual([[null], ["Something went wrong."]]);
	});
});
