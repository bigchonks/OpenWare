import { expect, test } from "vitest";
import {
	dialogSettings,
	expectFrame,
	objectNamed,
	openFixture,
	random,
	savePptx,
} from "./support.ts";
import {
	blankWithSmartArt,
	diagramParts,
	drawnTexts,
	expectRow,
	firstParagraph,
	lineShapes,
	nodeTexts,
	paragraphTexts,
	smartartOf,
	words,
} from "./support-tables.ts";

const levels = (texts: readonly string[], lowered: number | null = null) =>
	texts.map((text, index) => ({ text, level: index + 1 === lowered ? 2 : 1 }));

test("slides.smartart.insert", async () => {
	const tool = await openFixture("blank.pptx");
	await tool.run("smartart.insert", { layout: "Basic Block List" });
	const object = objectNamed(tool, "Diagram 1", 1);
	expect(object.kind).toBe("smartart");
	expectFrame(object, { left: 160, top: 90, width: 640, height: 360 });
	const graphic = smartartOf(tool);
	expect(graphic.layout).toBe("Basic Block List");
	expect(
		lineShapes(graphic).map((shape) => [paragraphTexts(shape.text).join(""), shape.prompt]),
	).toEqual(Array(5).fill(["", "[Text]"]));
	expect(graphic.lines).toEqual(levels(["", "", "", "", ""]));
	expect(graphic.textPane).toBe(true);
});

test("slides.smartart.text", async () => {
	const texts = words(random("slides.smartart.text"), 3);
	const tool = await blankWithSmartArt("Basic Process");
	await tool.run("smartart.set-text", { text: texts.join("\n") });
	expectRow(smartartOf(tool), texts, "right");
	const pptx = await savePptx(tool);
	const parts = diagramParts(pptx);
	expect(
		[parts.data, parts.layout, parts.quickStyle, parts.colours].map((part) =>
			part?.type.slice(part.type.lastIndexOf("/") + 1),
		),
	).toEqual(["diagramData", "diagramLayout", "diagramQuickStyle", "diagramColors"]);
	expect(nodeTexts(pptx.xml(parts.data?.target ?? "")).sort()).toEqual([...texts].sort());
	expect(parts.drawing, "the drawing part").toBeDefined();
	expect(drawnTexts(pptx.xml(parts.drawing?.target ?? "")).sort()).toEqual([...texts].sort());
});

test("slides.smartart.add-shape", async () => {
	const values = random("slides.smartart.add-shape");
	const texts = words(values, 3);
	const chosen = values.int(1, 3);
	const tool = await blankWithSmartArt("Basic Process", texts);
	await tool.run("smartart.select-shape", { line: chosen });
	await tool.run("smartart.add-shape", { position: "after" });
	expect(tool.state().selection.smartartLine).toBe(chosen + 1);
	await tool.run("smartart.select-shape", { line: chosen });
	await tool.run("smartart.add-shape", { position: "before" });
	expect(tool.state().selection.smartartLine).toBe(chosen);
	const added = [...texts];
	added.splice(chosen - 1, 1, "", texts[chosen - 1] ?? "", "");
	expect(lineShapes(smartartOf(tool)).map(firstParagraph)).toEqual(added);
	await tool.run("object.select", { objects: ["Diagram 1"] });
	await tool.run("smartart.add-shape");
	expect(lineShapes(smartartOf(tool)).map(firstParagraph)).toEqual([...added, ""]);
});

test("slides.smartart.levels", async () => {
	const values = random("slides.smartart.levels");
	const texts = words(values, 5);
	const chosen = values.int(2, 5);
	const tool = await blankWithSmartArt("Basic Block List", texts);
	await tool.run("smartart.select-shape", { line: chosen });
	await tool.run("smartart.demote");
	const demoted = smartartOf(tool);
	expect(demoted.lines).toEqual(levels(texts, chosen));
	const shapes = lineShapes(demoted);
	expect(shapes).toHaveLength(4);
	const parent = shapes.find((shape) => shape.line === chosen - 1);
	expect(
		parent?.text.paragraphs.map((paragraph) => [
			paragraph.runs.map((run) => run.text).join(""),
			paragraph.level,
		]),
	).toEqual([
		[texts[chosen - 2], 1],
		[texts[chosen - 1], 2],
	]);
	await tool.run("smartart.promote");
	const promoted = smartartOf(tool);
	expect(promoted.lines).toEqual(levels(texts));
	expect(lineShapes(promoted).map(firstParagraph)).toEqual(texts);
	await tool.run("object.select", { objects: ["Diagram 1"] });
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["smartart.promote", "smartart.demote"]),
	);
});

test("slides.smartart.order", async () => {
	const values = random("slides.smartart.order");
	const texts = words(values, 5);
	const chosen = values.int(1, 4);
	const tool = await blankWithSmartArt("Basic Block List", texts);
	await tool.run("smartart.select-shape", { line: chosen });
	await tool.run("smartart.add-bullet");
	expect(smartartOf(tool).lines[chosen]).toEqual({ text: "", level: 2 });
	await tool.run("smartart.select-shape", { line: chosen });
	await tool.run("smartart.move-down");
	const moved = [...texts];
	moved.splice(chosen - 1, 2, texts[chosen] ?? "", texts[chosen - 1] ?? "");
	const lines = levels(moved);
	lines.splice(chosen + 1, 0, { text: "", level: 2 });
	const graphic = smartartOf(tool);
	expect(graphic.lines).toEqual(lines);
	expect(lineShapes(graphic).map(firstParagraph)).toEqual(moved);
	await tool.run("smartart.select-shape", { line: 1 });
	expect(tool.state().disabled).toContain("smartart.move-up");
});

test("slides.smartart.settings", async () => {
	const layout = random("slides.smartart.settings").pick([
		"Vertical Bullet List",
		"Basic Cycle",
		"Organisation Chart",
		"Basic Venn",
		"Basic Matrix",
		"Basic Pyramid",
	]);
	const tool = await openFixture("blank.pptx");
	expect(await dialogSettings(tool, "smartart.insert")).toMatchObject({
		layout: "Basic Block List",
	});
	for (const chosen of ["Basic Process", layout]) {
		expect(await dialogSettings(tool, "smartart.insert", { layout: chosen })).toMatchObject({
			layout: chosen,
		});
	}
});
