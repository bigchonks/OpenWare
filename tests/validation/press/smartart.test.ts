import { expect, test } from "vitest";
import { drawnTexts, expectArrows, lineShapes, nodeTexts } from "../../harness/office/diagram.ts";
import {
	dialogSettings,
	expectSettings,
	makeLine,
	newDocument,
	objectNamed,
	openFile,
	type Press,
	place,
	random,
	saveDocx,
	selectObjects,
	textAt,
} from "./support.ts";
import {
	diagramParts,
	expectSize,
	GRAPHIC,
	linesOf,
	newWithSmartArt,
	OBJECT,
	shapeOf,
	shapeTexts,
	smartartOf,
	type,
	words,
} from "./support-media.ts";

const smartartLine = (tool: Press) => tool.state().selection.smartartLine;

test("press.smartart.insert", async () => {
	const values = random("press.smartart.insert");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const { start } = line.word(1, values.int(2, 7));
	const tool = await openFile(line.file);
	await place(tool, 1, start);
	await tool.run("smartart.insert", { layout: "Basic Block List" });
	expect(textAt(tool, 1)).toBe(text.slice(0, start) + OBJECT + text.slice(start));
	expect(tool.state().selection.objects).toEqual(["Diagram 1"]);
	expectSize(objectNamed(tool, "Diagram 1"), GRAPHIC);
	const graphic = smartartOf(tool);
	expect(graphic.layout).toBe("Basic Block List");
	expect(shapeTexts(graphic)).toEqual(["", "", "", "", ""]);
	expect(graphic.lines).toEqual(linesOf(["", "", "", "", ""]));
	expect(graphic.textPane, "the Text Pane shows").toBe(true);
});

test("press.smartart.text", async () => {
	const values = random("press.smartart.text");
	const texts = words(values, 3);
	const chosen = values.int(1, 3);
	const tool = await newWithSmartArt("Basic Process");
	await tool.run("smartart.set-text", { text: texts.join("\n") });
	await tool.run("smartart.edit-text", { line: chosen });
	await type(tool, "er");
	const typed = texts.map((text, index) => (index === chosen - 1 ? `${text}er` : text));
	expect(shapeTexts(smartartOf(tool))).toEqual(typed);
	expectArrows(smartartOf(tool), "right");
	const docx = await saveDocx(tool);
	expect(objectNamed(docx, "Diagram 1").xml.name).toBe("wp:inline");
	const parts = diagramParts(docx);
	expect(
		[parts.data, parts.layout, parts.quickStyle, parts.colours].map((part) =>
			part?.type.slice(part.type.lastIndexOf("/") + 1),
		),
	).toEqual(["diagramData", "diagramLayout", "diagramQuickStyle", "diagramColors"]);
	expect(nodeTexts(docx.xml(parts.data?.target ?? "")).sort()).toEqual([...typed].sort());
	expect(parts.drawing, "the drawing part").toBeDefined();
	expect(drawnTexts(docx.xml(parts.drawing?.target ?? "")).sort()).toEqual([...typed].sort());
});

test("press.smartart.add-shape", async () => {
	const values = random("press.smartart.add-shape");
	const texts = words(values, 3);
	const chosen = values.int(1, 3);
	const tool = await newWithSmartArt("Basic Process", texts);
	await tool.run("smartart.select-shape", { line: chosen });
	await tool.run("smartart.add-shape", { position: "after" });
	await tool.run("smartart.select-shape", { line: chosen });
	await tool.run("smartart.add-shape", { position: "before" });
	await selectObjects(tool, "Diagram 1");
	await tool.run("smartart.add-shape", { position: "after" });
	const added = texts.flatMap((text, index) => (index === chosen - 1 ? ["", text, ""] : [text]));
	expect(shapeTexts(smartartOf(tool))).toEqual([...added, ""]);
	expect(smartartLine(tool), "the line of the selected shape").toBe(6);
});

test("press.smartart.levels", async () => {
	const values = random("press.smartart.levels");
	const texts = words(values, 5);
	const chosen = values.int(2, 5);
	const tool = await newWithSmartArt("Basic Block List", texts);
	await tool.run("smartart.select-shape", { line: chosen });
	await tool.run("smartart.demote");
	expect(smartartOf(tool).lines).toEqual(linesOf(texts, chosen));
	expect(lineShapes(smartartOf(tool))).toHaveLength(4);
	expect(shapeOf(tool, chosen - 1).lines, "the shape before it").toEqual(
		linesOf(texts, chosen).slice(chosen - 2, chosen),
	);
	await tool.run("smartart.promote");
	expect(smartartOf(tool).lines).toEqual(linesOf(texts));
	expect(shapeTexts(smartartOf(tool))).toEqual(texts);
	await selectObjects(tool, "Diagram 1");
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["smartart.promote", "smartart.demote", "smartart.add-bullet"]),
	);
});

test("press.smartart.order", async () => {
	const values = random("press.smartart.order");
	const texts = words(values, 5);
	const [first = "", second = "", ...rest] = texts;
	const tool = await newWithSmartArt("Basic Block List", texts);
	await tool.run("smartart.select-shape", { line: 1 });
	await tool.run("smartart.add-bullet");
	expect(smartartOf(tool).lines).toEqual(linesOf([first, "", second, ...rest], 2));
	await tool.run("smartart.select-shape", { line: 1 });
	await tool.run("smartart.move-down");
	expect(smartartOf(tool).lines).toEqual(linesOf([second, first, "", ...rest], 3));
	expect(shapeTexts(smartartOf(tool))).toEqual([second, first, ...rest]);
	await tool.run("smartart.select-shape", { line: 1 });
	expect(tool.state().disabled).toContain("smartart.move-up");
});

test("press.smartart.settings", async () => {
	const tool = await newDocument();
	await expectSettings(tool, "press.smartart");
	const layout = "Basic Process";
	expect(await dialogSettings(tool, "smartart.insert", { layout })).toMatchObject({ layout });
});
