import { describe, expect, it } from "vitest";
import { columnPeaks } from "./column-peaks.ts";

describe("columnPeaks", () => {
	it("gives each column's lowest and highest sample", () => {
		const samples = new Float32Array([0.5, -0.5, 0, 0.25]);
		expect(columnPeaks(samples, 2)).toEqual([
			[-0.5, 0.5],
			[0, 0.25],
		]);
	});
});
