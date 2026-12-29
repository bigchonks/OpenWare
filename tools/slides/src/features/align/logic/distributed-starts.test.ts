// @vitest-environment node
import { describe, expect, it } from "vitest";
import { distributedStarts } from "./distributed-starts.ts";

const SLIDE = { start: 0, size: 960 };
const spans = [
	{ start: 400, size: 40 },
	{ start: 100, size: 40 },
	{ start: 150, size: 100 },
];

describe("distributedStarts", () => {
	it("keeps the outermost two and spaces those between them", () => {
		expect(distributedStarts(spans)).toEqual([400, 100, 220]);
	});

	it("fills an area, in the order the spans lie in", () => {
		expect(distributedStarts(spans, SLIDE)).toEqual([920, 0, 430]);
	});

	it("overlaps spans evenly that are too large for the area", () => {
		const large = [
			{ start: 0, size: 600 },
			{ start: 10, size: 600 },
		];
		expect(distributedStarts(large, SLIDE)).toEqual([0, 360]);
	});

	it("puts a single span in the middle", () => {
		expect(distributedStarts([{ start: 7, size: 60 }], SLIDE)).toEqual([450]);
	});
});
