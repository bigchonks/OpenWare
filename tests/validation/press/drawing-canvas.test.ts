import { expect, test } from "vitest";
import {
	expectFrame,
	newDocument,
	objectNamed,
	objectNames,
	random,
	saveDocx,
	selectObjects,
	textAt,
} from "./support.ts";
import { dragTo, drawFrame, type Frame } from "./support-shapes.ts";

/** A canvas on A4 floated from the start of a new document: at the margins' corner, as wide as New Drawing Canvas makes it. */
const CANVAS: Frame = { left: 72, top: 72, width: 432, height: 252 };

/** A new document with Canvas 1 set to In Front of Text and Rectangle 2 drawn in its left half. */
async function withCanvas(id: string) {
	const values = random(id);
	const inside = {
		left: values.int(80, 160),
		top: values.int(80, 180),
		width: values.int(40, 120),
		height: values.int(30, 120),
	};
	const tool = await newDocument();
	await tool.run("insert.drawing-canvas");
	await selectObjects(tool, "Canvas 1");
	await tool.run("arrange.wrap", { style: "in-front" });
	expectFrame(objectNamed(tool, "Canvas 1"), CANVAS);
	expect(await drawFrame(tool, "Rectangle", inside)).toBe("Rectangle 2");
	return { values, tool, inside };
}

test("press.drawing-canvas.insert", async () => {
	const tool = await newDocument();
	await tool.run("insert.drawing-canvas");
	expect(tool.state().selection.objects).toEqual(["Canvas 1"]);
	const canvas = objectNamed(tool, "Canvas 1");
	expectFrame(canvas, { width: 432, height: 252 });
	expect(canvas.wrapping).toBe("in-line");
	expect(canvas.anchor).toEqual({ in: null, paragraph: 1, offset: 0 });
	expect(textAt(tool, 1)).toBe("\uFFFC");
	const saved = objectNamed(await saveDocx(tool), "Canvas 1");
	expect(saved.xml.name).toBe("wp:inline");
	expectFrame(saved, { width: 432, height: 252 });
	expect(saved.graphic.name).toBe("wpc:wpc");
	expect(saved.children).toEqual([]);
});

test("press.drawing-canvas.draw", async () => {
	const { values, tool, inside } = await withCanvas("press.drawing-canvas.draw");
	const outside = {
		left: values.int(80, 300),
		top: values.int(420, 500),
		width: values.int(40, 200),
		height: values.int(40, 200),
	};
	const down = values.int(20, 80);
	expect(await drawFrame(tool, "Oval", outside)).toBe("Oval 3");
	await selectObjects(tool, "Canvas 1");
	const [x, y] = [values.int(300, 490), values.int(90, 300)];
	await dragTo(tool, [x, y], [x, y + down]);
	expectFrame(objectNamed(tool, "Canvas 1"), { ...CANVAS, top: CANVAS.top + down });
	expectFrame(objectNamed(tool, "Rectangle 2"), { ...inside, top: inside.top + down });
	expectFrame(objectNamed(tool, "Oval 3"), outside);
	expect(objectNames(tool)).toEqual(["Canvas 1", "Oval 3"]);
	expect(objectNamed(tool, "Canvas 1").children.map((child) => child.name)).toEqual([
		"Rectangle 2",
	]);
	const docx = await saveDocx(tool);
	const canvas = objectNamed(docx, "Canvas 1");
	expect(canvas.graphic.name).toBe("wpc:wpc");
	expect(canvas.children.map((child) => child.name)).toEqual(["Rectangle 2"]);
	expect(docx.objects.map((object) => [object.name, object.xml.name])).toEqual(
		expect.arrayContaining([["Oval 3", "wp:anchor"]]),
	);
});

test("press.drawing-canvas.fit-expand", async () => {
	const { tool, inside } = await withCanvas("press.drawing-canvas.fit-expand");
	await selectObjects(tool, "Canvas 1");
	await tool.run("shape.canvas-fit");
	expectFrame(objectNamed(tool, "Canvas 1"), inside);
	expectFrame(objectNamed(tool, "Rectangle 2"), inside);
	await tool.run("shape.canvas-expand");
	const { width, height } = inside;
	const expanded = { ...inside, width: width + 36, height: height + 36 };
	expectFrame(objectNamed(tool, "Canvas 1"), expanded);
	expectFrame(objectNamed(tool, "Rectangle 2"), inside);
});

test("press.drawing-canvas.scale", async () => {
	const { values, tool, inside } = await withCanvas("press.drawing-canvas.scale");
	const share = values.pick([0.25, 0.5, 0.75]);
	const scaled = (frame: Frame) => ({
		left: CANVAS.left + (frame.left - CANVAS.left) * share,
		top: CANVAS.top + (frame.top - CANVAS.top) * share,
		width: frame.width * share,
		height: frame.height * share,
	});
	const canvas = scaled(CANVAS);
	await selectObjects(tool, "Canvas 1");
	await tool.run("shape.canvas-scale", { on: true });
	await tool.run("object.resize", {
		handle: "bottom-right",
		toX: canvas.left + canvas.width,
		toY: canvas.top + canvas.height,
	});
	expectFrame(objectNamed(tool, "Canvas 1"), canvas);
	expectFrame(objectNamed(tool, "Rectangle 2"), scaled(inside));
});
