import { describe, expect, it } from "vitest";
import { formatBytes } from "./format.ts";

describe("formatBytes", () => {
	it.each([
		[0, "0 B"],
		[1023, "1023 B"],
		[1536, "1.5 KB"],
		[50 * 1024 * 1024, "50 MB"],
	])("formats %d", (bytes, text) => {
		expect(formatBytes(bytes)).toBe(text);
	});
});
