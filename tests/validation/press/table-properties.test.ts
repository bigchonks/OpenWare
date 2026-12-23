import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	find,
	numberAt,
	openFile,
	random,
	saveDocx,
	TOLERANCE,
	tableAt,
	word,
} from "./support.ts";
import {
	expectRepeated,
	expectTwips,
	exportedPages,
	MARGIN,
	makeLongTable,
	newTable,
	placeInCell,
	reportInCell,
	rowSwitch,
	savedPercent,
	TEXT_WIDTH,
	THIRD,
} from "./support-tables.ts";

test("press.table-properties.alignment", async () => {
	const values = random("press.table-properties.alignment");
	const { tool } = await reportInCell(values);
	const percent = values.int(40, 80);
	const width = (TEXT_WIDTH * percent) / 100;
	await tool.run("table.properties", { preferredWidth: `${percent}%`, alignment: "centre" });
	const table = tableAt(tool, 1);
	expectNear(table.width, width, TOLERANCE.about, "the table's width");
	const left = MARGIN + (TEXT_WIDTH - width) / 2;
	expectNear(table.left, left, TOLERANCE.about, "the table's left border");
	const saved = tableAt(await saveDocx(tool), 1);
	expect(savedPercent(saved)).toBe(percent);
	expect(find(saved.xml, "w:tblPr/w:jc")?.attributes["w:val"]).toBe("center");
});

test("press.table-properties.wrapping", async () => {
	const { tool } = await reportInCell(random("press.table-properties.wrapping"));
	const saved = async () => find(tableAt(await saveDocx(tool), 1).xml, "w:tblPr/w:tblpPr");
	await tool.run("table.properties", { wrapping: "around" });
	await tool.run("table.positioning", { horizontal: "right", horizontalFrom: "margin" });
	const place = await saved();
	expect(place?.attributes["w:horzAnchor"]).toBe("margin");
	expect(place?.attributes["w:tblpXSpec"]).toBe("right");
	expect(place?.attributes["w:vertAnchor"]).toBe("text");
	expectTwips(numberAt(place, "w:leftFromText"), 9, "w:leftFromText");
	await tool.run("table.properties", { wrapping: "none" });
	expect(await saved()).toBeUndefined();
});

test("press.table-properties.row-breaks", async () => {
	const values = random("press.table-properties.row-breaks");
	const words: string[] = [];
	for (let count = 0; count < 10; count++) words.push(word(values, words));
	const tool = await newTable(1, 2);
	await tool.run("table.properties", { rowHeight: 600, heightRule: "exactly" });
	await placeInCell(tool, 2, 1);
	await tool.run("text.type", { text: words.join("\n") });
	const [first = "", last = ""] = [words[0], words[9]];
	const [upper, lower] = await exportedPages(tool);
	expect(upper, "page 1").toContain(first);
	expect(lower, "page 2").toContain(last);
	await tool.run("table.properties", { breakAcrossPages: false });
	const [before, after] = await exportedPages(tool);
	for (const each of words) {
		expect(before, "page 1 with the row kept whole").not.toContain(each);
		expect(after, "page 2 with the row kept whole").toContain(each);
	}
	expect(rowSwitch(tableAt(await saveDocx(tool), 1), 2, "w:cantSplit")).toBe(true);
});

test("press.table-properties.header", async () => {
	const long = makeLongTable(random("press.table-properties.header"), 2);
	const tool = await openFile(long.file);
	await placeInCell(tool, 1, 1);
	await tool.run("table.properties", { repeatHeader: true });
	expectRepeated(await exportedPages(tool), long.head);
	expect(tableAt(tool, 1).rows).toHaveLength(long.rows);
	expect(rowSwitch(tableAt(await saveDocx(tool), 1), 1, "w:tblHeader")).toBe(true);
});

test("press.table-properties.alt-text", async () => {
	const values = random("press.table-properties.alt-text");
	const { tool, report } = await reportInCell(values);
	const title = word(values);
	const description = `${title} ${report.word(3, 2).text}`;
	await tool.run("table.properties", { title, description });
	const saved = tableAt(await saveDocx(tool), 1);
	const written = (name: string) => find(saved.xml, `w:tblPr/${name}`)?.attributes["w:val"];
	expect(written("w:tblCaption")).toBe(title);
	expect(written("w:tblDescription")).toBe(description);
});

test("press.table-properties.settings", async () => {
	const { tool } = await reportInCell(random("press.table-properties.settings"));
	await expectSettings(tool, "press.table-properties");
	const opened = await dialogSettings(tool, "table.properties");
	expect(opened).toMatchObject({ alignment: "left", wrapping: "none", breakAcrossPages: true });
	expectNear(Number(opened.columnWidth), THIRD, TOLERANCE.about, "columnWidth");
});
