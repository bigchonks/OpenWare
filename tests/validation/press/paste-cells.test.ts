import { expect, test } from "vitest";
import { blocksIn, place, tableAt, tableTexts, textsIn } from "./support.ts";
import { openReport, runDisabled, selectWord } from "./support-text.ts";

const cell = (row: number, column: number) => ({ table: 1, row, column });

test("press.paste-cells.rows", async () => {
	const { values, report, tool } = await openReport("press.paste-cells.rows");
	const [header, north, south] = report.table;
	await tool.run("table.select", { what: "row", ...cell(3, 1) });
	await tool.run("edit.copy");
	await place(tool, 1, 0, cell(2, values.int(1, 3)));
	await tool.run("edit.paste-cells", { as: "rows" });
	expect(tableTexts(tableAt(tool, 1))).toEqual([header, south, north, south]);
	await tool.run("edit.undo");
	expect(tableTexts(tableAt(tool, 1))).toEqual(report.table);
	await tool.run("edit.paste-cells", { as: "merge" });
	expect(tableTexts(tableAt(tool, 1))).toEqual([header, north, south, south]);
});

test("press.paste-cells.columns", async () => {
	const { report, tool } = await openReport("press.paste-cells.columns");
	await tool.run("table.select", { what: "column", ...cell(1, 3) });
	await tool.run("edit.copy");
	await place(tool, 1, 0, cell(1, 1));
	await tool.run("edit.paste-cells", { as: "columns" });
	expect(tableTexts(tableAt(tool, 1))).toEqual(report.table.map((row) => [row[2], ...row]));
});

test("press.paste-cells.overwrite", async () => {
	const { report, tool } = await openReport("press.paste-cells.overwrite");
	const [header = [], north = [], south = []] = report.table;
	await tool.run("table.select", { what: "cell", ...cell(1, 2), toRow: 2, toColumn: 3 });
	await tool.run("edit.copy");
	await place(tool, 1, 0, cell(2, 2));
	await tool.run("edit.paste-cells", { as: "overwrite" });
	expect(tableTexts(tableAt(tool, 1))).toEqual([
		header,
		[north[0], header[1], header[2]],
		[south[0], north[1], north[2]],
	]);
});

test("press.paste-cells.nest", async () => {
	const { report, tool } = await openReport("press.paste-cells.nest");
	const [, north, south = []] = report.table;
	const last = cell(3, 3);
	await tool.run("table.select", { what: "row", ...cell(2, 1) });
	await tool.run("edit.copy");
	await place(tool, 1, 0, last);
	await tool.run("edit.paste-cells", { as: "nest" });
	expect(tableAt(tool, 1).rows.map((row) => row.cells.length)).toEqual([3, 3, 3]);
	expect(blocksIn(tool, last).filter((block) => block.kind === "table")).toHaveLength(1);
	expect(tableTexts(tableAt(tool, 1, last))).toEqual([north]);
	expect(textsIn(tool, last).filter((text) => text !== "")).toEqual([south[2]]);
});

test("press.paste-cells.disabled", async () => {
	const { values, report, tool } = await openReport("press.paste-cells.disabled");
	const { body } = tool.state();
	const tryRows = async () => {
		expect(tool.state().disabled).toContain("edit.paste-cells");
		await runDisabled(tool, "edit.paste-cells", { as: "rows" });
		expect(tool.state().body).toEqual(body);
	};
	await selectWord(tool, report.word(3, values.int(2, 8)), 3);
	await tool.run("edit.copy");
	await place(tool, 1, 0, cell(1, 1));
	await tryRows();
	await tool.run("table.select", { what: "row", ...cell(2, 1) });
	await tool.run("edit.copy");
	await place(tool, 3);
	await tryRows();
});
