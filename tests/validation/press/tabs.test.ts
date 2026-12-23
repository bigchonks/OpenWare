import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	findAll,
	makeDocument,
	makeLine,
	numberAt,
	openFile,
	type Press,
	paragraphAt,
	place,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	setting,
	styleNamed,
	TOLERANCE,
	textAt,
	word,
	writeDocx,
	type XmlElement,
} from "./support.ts";

/** Expects exactly these tab stops of paragraph 1, by position. */
function expectStops(tool: Press, ...expected: [number, string, string][]): void {
	const stops = paragraphAt(tool, 1).tabStops;
	expect(stops.map(({ alignment, leader }) => [alignment, leader])).toEqual(
		expected.map(([, alignment, leader]) => [alignment, leader]),
	);
	expected.forEach(([position], index) => {
		expectNear(stops[index]?.position, position, TOLERANCE.length, `tab stop ${index + 1}`);
	});
}

/** The w:tab elements of a w:p or a w:style as [w:val, w:pos, w:leader], none for a leader left out. */
function savedStops(element: XmlElement): [string, number, string][] {
	return findAll(element, "w:pPr/w:tabs/w:tab").map((tab) => [
		tab.attributes["w:val"] ?? "",
		numberAt(tab, "w:pos") ?? Number.NaN,
		tab.attributes["w:leader"] ?? "none",
	]);
}

test("press.tabs.set", async () => {
	const values = random("press.tabs.set");
	const [centre, right] = [values.int(150, 250), values.int(300, 440)];
	const typed = String(values.int(10, 99));
	const line = makeLine(values);
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await tool.run("format.tabs", {
		stops: [
			{ position: right, alignment: "Right", leader: "Dots" },
			{ position: centre, alignment: "Centre" },
		],
	});
	await tool.run("text.type", { text: "\t" });
	await tool.run("text.type", { text: typed });
	expectStops(tool, [centre, "Centre", "None"], [right, "Right", "Dots"]);
	const docx = await saveDocx(tool);
	const stops = savedStops(paragraphAt(docx, 1).xml).sort((one, other) => one[1] - other[1]);
	expect(stops).toEqual([
		["center", centre * 20, "none"],
		["right", right * 20, "dot"],
	]);
	expect(textAt(docx, 1)).toBe(`${line.paragraph(1).text}\t${typed}`);
});

test("press.tabs.ruler", async () => {
	const values = random("press.tabs.ruler");
	const [first, second, to] = [values.int(60, 100), values.int(150, 200), values.int(110, 140)];
	const tool = await openFile(makeLine(values).file);
	await place(tool, 1);
	await tool.run("paragraph.add-tab", { position: first, alignment: "Decimal" });
	await tool.run("paragraph.add-tab", { position: second, alignment: "Left" });
	expectStops(tool, [first, "Decimal", "None"], [second, "Left", "None"]);
	await tool.run("paragraph.move-tab", { position: first, to });
	await tool.run("paragraph.move-tab", { position: second });
	expectStops(tool, [to, "Decimal", "None"]);
});

test("press.tabs.clear-style", async () => {
	const text = `${word(random("press.tabs.clear-style"))}.`;
	const file = { name: "header.docx", bytes: writeDocx({ blocks: [{ text, style: "Header" }] }) };
	const tool = await openFile(file);
	expectStops(tool, [225.65, "Centre", "None"], [451.3, "Right", "None"]);
	await place(tool, 1);
	await tool.run("format.tabs", { clear: [225.65] });
	expectStops(tool, [451.3, "Right", "None"]);
	const docx = await saveDocx(tool);
	const cleared = savedStops(paragraphAt(docx, 1).xml).filter(([kind]) => kind === "clear");
	expect(cleared.map(([, position]) => position)).toEqual([4513]);
	const style = savedStops(styleNamed(docx, "Header").xml);
	expect(style.map(([kind, position]) => [kind, position])).toEqual([
		["center", 4513],
		["right", 9026],
	]);
});

test("press.tabs.default-stops", async () => {
	const values = random("press.tabs.default-stops");
	const defaultStops = values.int(18, 34);
	const tool = await openFile(makeDocument(values).file);
	await place(tool, 3);
	await tool.run("format.tabs", { defaultStops });
	await place(tool, 5);
	await tool.run("paragraph.increase-indent");
	const { left } = paragraphAt(tool, 5).indent;
	expectNear(left, defaultStops, TOLERANCE.length, "the left indent of paragraph 5");
	const docx = await saveDocx(tool);
	expect(numberAt(setting(docx, "w:defaultTabStop"), "w:val")).toBe(defaultStops * 20);
});

test("press.tabs.problems", async () => {
	const values = random("press.tabs.problems");
	const [far, missing] = [values.int(1585, 5000), values.int(20, 200)];
	const tool = await openFile(makeLine(values).file);
	await place(tool, 1);
	const stops = [{ position: far, alignment: "Left" }];
	expect(await problemAfter(tool, () => tool.run("format.tabs", { stops }))).toBe(
		"Tab stop position must be between -1584 and 1584 pt.",
	);
	const move = { position: missing, to: missing + 10 };
	expect(await problemAfter(tool, () => tool.run("paragraph.move-tab", move))).toBe(
		`There is no tab stop at ${missing} pt.`,
	);
	expectStops(tool);
});

test("press.tabs.settings", async () => {
	const tool = await openFile(makeLine(random("press.tabs.settings")).file);
	await place(tool, 1);
	await expectSettings(tool, "press.tabs");
	expect(await dialogSettings(tool, "format.tabs")).toMatchObject({ defaultStops: 36, stops: [] });
});
