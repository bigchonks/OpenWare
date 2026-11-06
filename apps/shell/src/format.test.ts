import { describe, expect, it } from "vitest";
import { formatBytes, formatDay } from "./format.ts";

describe("formatBytes", () => {
	it.each([
		[0, "0 B"],
		[1023, "1023 B"],
		[1536, "1.5 KB"],
		[50 * 1024 * 1024, "50 MB"],
		[1024 ** 3, "1 GB"],
	])("formats %d", (bytes, text) => {
		expect(formatBytes(bytes)).toBe(text);
	});
});

describe("formatDay", () => {
	it("shows the same day for a timestamp and an ISO string, without the time", () => {
		const day = formatDay(Date.UTC(2026, 10, 6, 12));
		expect(day).toBe(formatDay("2026-11-06T12:00:00Z"));
		expect(day).not.toMatch(/12:00/);
	});
});
