import { describe, expect, it } from "vitest";
import { sheetLayout } from "./sheet-layout.ts";

describe("sheetLayout", () => {
	it("puts two portrait pages side by side on a landscape sheet", () => {
		expect(sheetLayout(2, 600, 800)).toEqual({
			size: [800, 600],
			cells: [
				{ x: 0, y: 0, width: 400, height: 600 },
				{ x: 400, y: 0, width: 400, height: 600 },
			],
		});
	});

	it("puts four pages in a two by two grid starting at the top left", () => {
		const { cells } = sheetLayout(4, 600, 800);
		expect(cells[0]).toEqual({ x: 0, y: 400, width: 300, height: 400 });
		expect(cells[3]).toEqual({ x: 300, y: 0, width: 300, height: 400 });
	});
});
