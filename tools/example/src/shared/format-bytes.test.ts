import { describe, expect, it } from "vitest";
import { formatBytes } from "./format-bytes.ts";

describe("formatBytes", () => {
	it.each([
		[0, "0 B"],
		[1023, "1023 B"],
		[1536, "1.5 KB"],
		[20 * 1024 * 1024, "20 MB"],
		[5 * 1024 ** 4, "5120 GB"],
	])("formats %d as %s", (bytes, expected) => {
		expect(formatBytes(bytes)).toBe(expected);
	});
});
