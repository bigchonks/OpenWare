import { expect, test } from "vitest";
import {
	descendants,
	find,
	fixture,
	isOn,
	makeDocument,
	makeLine,
	makeShapes,
	objectNamed,
	objectNames,
	paragraphAt,
	place,
	placeAtEnd,
	random,
	runsBetween,
	saveDocx,
	selectObjects,
	selectText,
	tableAt,
	tableTexts,
	textsIn,
} from "./support.ts";
import { changeOf, changesOf, moveParagraph, openTracked } from "./support-review.ts";

test("press.track-formatting.font", async () => {
	const values = random("press.track-formatting.font");
	const line = makeLine(values);
	const { text, start, end } = line.word(1, values.int(2, 6));
	const tool = await openTracked(line.file);
	await selectText(tool, 1, text);
	await tool.run("text.bold");
	await tool.run("text.italic");
	expect(tool.state().changes).toHaveLength(1);
	expect(tool.state().changes[0]).toMatchObject({
		...{ kind: "Formatted", text, description: "Font: Bold, Italic" },
	});
	const run = runsBetween(paragraphAt(await saveDocx(tool), 1), start, end)[0];
	const own = run && find(run.xml, "w:rPr");
	const old = find(own, "w:rPrChange/w:rPr");
	expect(find(own, "w:rPrChange")).toBeDefined();
	expect(["w:b", "w:i"].map((name) => isOn(find(own, name)))).toEqual([true, true]);
	expect(["w:b", "w:i"].map((name) => isOn(find(old, name)))).toEqual([false, false]);
	await tool.run("tracking.reject");
	const runs = runsBetween(paragraphAt(tool, 1), start, end);
	expect(runs.some((each) => each.bold || each.italic)).toBe(false);
	expect(changesOf(tool)).toEqual([]);
});

test("press.track-formatting.paragraph", async () => {
	const tool = await openTracked(makeDocument(random("press.track-formatting.paragraph")).file);
	await place(tool, 5, 3);
	await tool.run("paragraph.align-centre");
	expect(tool.state().changes).toHaveLength(1);
	const centred = { kind: "Formatted", paragraph: 5, description: "Centred" };
	expect(tool.state().changes[0]).toMatchObject(centred);
	const { xml } = paragraphAt(await saveDocx(tool), 5);
	expect(find(xml, "w:pPr/w:jc")?.attributes["w:val"]).toBe("center");
	expect(find(xml, "w:pPr/w:pPrChange")).toBeDefined();
	expect(find(xml, "w:pPr/w:pPrChange/w:pPr/w:jc")).toBeUndefined();
	await tool.run("tracking.reject");
	expect(paragraphAt(tool, 5).align).toBe("left");
});

test("press.track-formatting.move", async () => {
	const report = makeDocument(random("press.track-formatting.move"));
	const texts = report.paragraphs.map((paragraph) => paragraph.text);
	const moved = report.paragraph(5).text;
	const tool = await openTracked(report.file);
	await moveParagraph(tool);
	expect(textsIn(tool)).toEqual([...texts.slice(0, 9), moved, ...texts.slice(9)]);
	expect(changeOf(tool, "Moved from").paragraph).toBe(5);
	expect(changeOf(tool, "Moved to").paragraph).toBe(10);
	const { document } = await saveDocx(tool);
	expect(descendants(document, "w:moveFrom").length).toBeGreaterThan(0);
	expect(descendants(document, "w:moveTo").length).toBeGreaterThan(0);
	expect(descendants(document, "w:del")).toEqual([]);
});

test("press.track-formatting.accept-move", async () => {
	const report = makeDocument(random("press.track-formatting.accept-move"));
	const texts = report.paragraphs.map((paragraph) => paragraph.text);
	const moved = report.paragraph(5).text;
	const tool = await openTracked(report.file);
	await moveParagraph(tool);
	await tool.run("tracking.accept", { change: changeOf(tool, "Moved from").number });
	expect(textsIn(tool)).toEqual([
		...texts.slice(0, 4),
		...texts.slice(5, 9),
		moved,
		...texts.slice(9),
	]);
	expect(changesOf(tool)).toEqual([]);
	await tool.run("edit.undo");
	await tool.run("tracking.reject", { change: changeOf(tool, "Moved to").number });
	expect(textsIn(tool)).toEqual(texts);
	expect(changesOf(tool)).toEqual([]);
});

test("press.track-formatting.rows", async () => {
	const values = random("press.track-formatting.rows");
	const report = makeDocument(values);
	const cell = { table: 1, row: 2, column: values.int(1, 3) };
	const [header = [], first = [], last = []] = report.table;
	const empty = ["", "", ""];
	const tool = await openTracked(report.file);
	await place(tool, 1, 0, cell);
	await tool.run("table.insert-row-below");
	await place(tool, 1, 0, cell);
	await tool.run("table.delete-rows");
	expect(tableTexts(tableAt(tool, 1))).toEqual([header, first, empty, last]);
	expect(changesOf(tool).map(([kind]) => kind)).toEqual(["Deleted row", "Inserted row"]);
	const { rows } = tableAt(await saveDocx(tool), 1);
	const marks = rows.map((row) =>
		["w:del", "w:ins"].filter((name) => find(row.xml, `w:trPr/${name}`) !== undefined),
	);
	expect(marks).toEqual([[], ["w:del"], ["w:ins"], []]);
	await tool.run("tracking.accept-all");
	expect(tableTexts(tableAt(tool, 1))).toEqual([header, empty, last]);
});

test("press.track-formatting.objects", async () => {
	const values = random("press.track-formatting.objects");
	const tool = await openTracked(makeShapes(values).file);
	const before = objectNamed(tool, "Rectangle 1").left;
	await selectObjects(tool, "Rectangle 1");
	await tool.run("object.nudge", { direction: "right" });
	expect(objectNamed(tool, "Rectangle 1").left).toBeGreaterThan(before + 0.5);
	expect(changesOf(tool)).toEqual([]);
	await placeAtEnd(tool, 1);
	await tool.run("insert.pictures", { files: [fixture("photo.png")] });
	await selectObjects(tool, "Oval 2");
	await tool.run("text.delete");
	expect(changesOf(tool).sort()).toEqual([
		["Deleted", "Guest", "\uFFFC"],
		["Inserted", "Guest", "\uFFFC"],
	]);
	expect(objectNames(tool)).toContain("Oval 2");
});
