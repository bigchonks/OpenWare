import { describe, expect, it } from "vitest";
import { buildReport } from "./build-report.ts";

describe("buildReport", () => {
	it("lists every inspection under a header", () => {
		const report = buildReport([
			{ name: "a.txt", size: 9, checksum: "11e60398" },
			{ name: "b.bin", size: 0, checksum: "00000001" },
		]);
		expect(report).toBe("adler32   bytes  name\n11e60398  9  a.txt\n00000001  0  b.bin\n");
	});

	it("returns only the header when empty", () => {
		expect(buildReport([])).toBe("adler32   bytes  name\n");
	});
});
