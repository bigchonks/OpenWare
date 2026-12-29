// @vitest-environment node
import { describe, expect, it } from "vitest";
import { tableElementOf } from "./table.ts";
import { tableFrame } from "./table-element.ts";
import { readGrid, withGrid } from "./table-grid.ts";
import { childrenNamed, element, findChild, type XmlElement } from "./xml.ts";

const cell = (attributes: Record<string, string | number> = {}) => element("a:tc", attributes);

/** A graphic frame whose table has columns of 100 EMU and the rows of cells given. */
function frameOf(columns: number, rows: readonly (readonly XmlElement[])[]): XmlElement {
	const table = element("a:tbl", {}, [
		element(
			"a:tblGrid",
			{},
			Array.from({ length: columns }, () => element("a:gridCol", { w: 100 })),
		),
		...rows.map((cells) => element("a:tr", { h: 50 }, cells)),
	]);
	return element("p:graphicFrame", {}, [
		element("p:xfrm", {}, [element("a:ext", { cx: 1, cy: 1 })]),
		element("a:graphic", {}, [element("a:graphicData", {}, [table])]),
	]);
}

/** The attributes of each a:tc of a frame's table, row by row. */
function spansIn(frame: XmlElement): Record<string, string>[][] {
	return childrenNamed(tableElementOf(frame), "a:tr").map((row) =>
		childrenNamed(row, "a:tc").map(({ attributes }) => ({ ...attributes })),
	);
}

describe("readGrid", () => {
	it("reads merged cells and writes them as they were", () => {
		const frame = frameOf(3, [
			[cell({ gridSpan: 2, rowSpan: 2 }), cell({ rowSpan: 2, hMerge: 1 }), cell()],
			[cell({ gridSpan: 2, vMerge: 1 }), cell({ hMerge: 1, vMerge: 1 }), cell()],
		]);
		const grid = readGrid(frame);
		expect(grid.cells).toHaveLength(3);
		expect(spansIn(withGrid(frame, grid, 1))).toEqual(spansIn(frame));
		expect(findChild(withGrid(frame, grid, 1), "p:xfrm/a:ext")?.attributes).toEqual({
			cx: "300",
			cy: "100",
		});
	});

	it("covers each place once in a table with missing cells and spans that do not fit", () => {
		const frame = frameOf(3, [
			[cell({ gridSpan: 1e9, rowSpan: -4 }), cell({ hMerge: 1 })],
			[cell({ vMerge: 1 }), cell({ rowSpan: 9 }), cell(), cell()],
			[],
		]);
		const { cells } = readGrid(frame);
		const places = cells.flatMap(({ rows, columns }) =>
			Array.from({ length: rows.size * columns.size }, (_, index) =>
				[
					rows.start + Math.floor(index / columns.size),
					columns.start + (index % columns.size),
				].join(),
			),
		);
		expect(places).toHaveLength(9);
		expect(new Set(places).size).toBe(9);
	});

	it("refuses a table that claims to be enormous", () => {
		const identity = { id: 2, name: "Table 1" };
		const place = { left: 0, top: 0, width: 100, rowHeight: 10 };
		const frame = tableFrame({ identity, ...place, columns: 75, rows: 134 });
		expect(() => readGrid(frame)).toThrow("at most");
	});
});
