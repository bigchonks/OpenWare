import { expect, test } from "vitest";
import { expectArrows, expectPlaces, lineShapes, uniqueId } from "../../harness/office/diagram.ts";
import {
	descendants,
	expectNear,
	objectNamed,
	type Press,
	random,
	saveDocx,
	selectObjects,
	TOLERANCE,
} from "./support.ts";
import {
	diagramParts,
	expectSize,
	GRAPHIC,
	linesOf,
	newWithSmartArt,
	shapeOf,
	shapeTexts,
	smartartOf,
	words,
} from "./support-media.ts";

const OFFICE_ART = "urn:microsoft.com/office/officeart/2005/8";

const centreOf = (shape: { left: number; top: number; width: number; height: number }) => ({
	x: shape.left + shape.width / 2,
	y: shape.top + shape.height / 2,
});

/** Expects two shapes to have the same centre, about. */
function expectSameCentre(
	actual: Parameters<typeof centreOf>[0],
	expected: Parameters<typeof centreOf>[0],
): void {
	const [found, wanted] = [centreOf(actual), centreOf(expected)];
	expectNear(found.x, wanted.x, TOLERANCE.about, "the centre across");
	expectNear(found.y, wanted.y, TOLERANCE.about, "the centre down");
}

test("press.smartart-design.layout", async () => {
	const texts = words(random("press.smartart-design.layout"), 5);
	const tool = await newWithSmartArt("Basic Block List", texts);
	await tool.run("smartart.layout", { layout: "Basic Process" });
	expect(smartartOf(tool).lines).toEqual(linesOf(texts));
	expect(shapeTexts(smartartOf(tool))).toEqual(texts);
	expectArrows(smartartOf(tool), "right");
	expectSize(objectNamed(tool, "Diagram 1"), GRAPHIC);
	const docx = await saveDocx(tool);
	expect(uniqueId(docx, diagramParts(docx).layout)).toBe(`${OFFICE_ART}/layout/process1`);
});

test("press.smartart-design.look", async () => {
	const tool = await newWithSmartArt("Basic Block List");
	const expectLook = async (colours: string, style: string) => {
		expect(tool.state().disabled).toContain("smartart.edit-2d");
		const docx = await saveDocx(tool);
		const parts = diagramParts(docx);
		expect(uniqueId(docx, parts.colours)).toMatch(new RegExp(`colors/${colours}$`));
		expect(uniqueId(docx, parts.quickStyle)).toMatch(new RegExp(`quickstyle/${style}$`));
	};
	await expectLook("accent1_2", "simple1");
	await tool.run("smartart.colours", { colours: "Colourful - Accent Colours" });
	await tool.run("smartart.style", { style: "Intense Effect" });
	await expectLook("colorful1", "simple5");
});

test("press.smartart-design.rtl", async () => {
	const texts = words(random("press.smartart-design.rtl"), 3);
	const tool = await newWithSmartArt("Basic Process", texts);
	const before = smartartOf(tool).shapes;
	await tool.run("smartart.right-to-left", { on: true });
	expect(shapeTexts(smartartOf(tool))).toEqual(texts);
	expectArrows(smartartOf(tool), "left");
	await tool.run("smartart.right-to-left", { on: false });
	expectArrows(smartartOf(tool), "right");
	expectPlaces(smartartOf(tool).shapes, before);
});

test("press.smartart-design.shape", async () => {
	const values = random("press.smartart-design.shape");
	const texts = words(values, 3);
	const chosen = values.int(1, 3);
	const tool = await newWithSmartArt("Basic Process", texts);
	const before = shapeOf(tool, chosen);
	const others = (from: Press) =>
		lineShapes(smartartOf(from)).filter((shape) => shape.line !== chosen);
	const untouched = others(tool);
	const expectTimes = (scale: number) => {
		const shape = shapeOf(tool, chosen);
		expect(shape.geometry).toBe("ellipse");
		for (const side of ["width", "height"] as const) {
			const expected = before[side] * scale;
			expectNear(shape[side], expected, Math.max(1, expected * TOLERANCE.share), side);
		}
		expectSameCentre(shape, before);
	};
	await tool.run("smartart.select-shape", { line: chosen });
	await tool.run("smartart.change-shape", { shape: "Oval" });
	await tool.run("smartart.larger");
	expectTimes(1.1);
	await tool.run("smartart.smaller");
	expectTimes(1);
	expectPlaces(others(tool), untouched);
	expect(others(tool).map((shape) => shape.geometry)).toEqual(
		untouched.map((shape) => shape.geometry),
	);
	await selectObjects(tool, "Diagram 1");
	expect(tool.state().disabled).toContain("smartart.larger");
});

test("press.smartart-design.branches", async () => {
	const [head = "", ...under] = words(random("press.smartart-design.branches"), 4);
	const lines = [head, ...under.map((text) => `\t${text}`)];
	const tool = await newWithSmartArt("Organisation Chart", lines);
	await tool.run("smartart.select-shape", { line: 1 });
	await tool.run("smartart.branch-layout", { layout: "Left Hanging" });
	const [top, ...hanging] = lineShapes(smartartOf(tool));
	expect(hanging.map((shape) => shape.lines[0]?.text)).toEqual(under);
	const trunk = top === undefined ? Number.NaN : centreOf(top).x;
	hanging.forEach((shape, index) => {
		expect(centreOf(shape).x, `shape ${index + 1} is left of the line`).toBeLessThan(trunk);
		const above = hanging[index - 1] ?? top;
		expect(shape.top, `shape ${index + 1} is lower than the one before`).toBeGreaterThan(
			(above?.top ?? 0) + (above?.height ?? 0),
		);
	});
	const docx = await saveDocx(tool);
	const data = docx.xml(diagramParts(docx).data?.target ?? "");
	expect(descendants(data, "dgm:hierBranch").map((branch) => branch.attributes.val)).toContain("l");
	const other = await newWithSmartArt("Basic Process");
	expect(other.state().disabled).toContain("smartart.branch-layout");
});

test("press.smartart-design.reset", async () => {
	const values = random("press.smartart-design.reset");
	const texts = words(values, 3);
	const chosen = values.int(1, 3);
	const digits = [1, 2, 3, 4, 5, 6].map(() => values.pick([..."0123456789ABCDEF"]));
	const colour = `#${digits.join("")}`;
	const tool = await newWithSmartArt("Basic Process", texts);
	await tool.run("smartart.select-shape", { line: chosen });
	await tool.run("shape.fill", { colour });
	const before = smartartOf(tool);
	expect(shapeOf(tool, chosen).fill.colour?.hex).toBe(colour);
	await selectObjects(tool, "Diagram 1");
	await tool.run("smartart.reset-graphic");
	const after = smartartOf(tool);
	const fills = lineShapes(after).map((shape) => shape.fill);
	expect(fills, "each shape's fill").toEqual(Array(3).fill(fills[chosen === 1 ? 1 : 0]));
	expect(fills[chosen - 1]?.colour?.hex).not.toBe(colour);
	expect([after.layout, after.lines]).toEqual([before.layout, before.lines]);
	expectPlaces(after.shapes, before.shapes);
});
