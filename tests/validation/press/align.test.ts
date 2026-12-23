import { expect, test } from "vitest";
import {
	expectFrame,
	newDocument,
	objectNamed,
	openFile,
	openFixture,
	random,
	saveDocx,
	selectObjects,
} from "./support.ts";
import {
	arranged,
	bottom,
	bounds,
	centre,
	drawFrame,
	expectAxis,
	expectDisabled,
	expectEnabled,
	MARGINS,
	PAGE,
	right,
} from "./support-arrange.ts";

const DISTRIBUTE = ["arrange.distribute-horizontally", "arrange.distribute-vertically"];

test("press.align.selected", async () => {
	const drawing = arranged(random("press.align.selected"));
	const names = ["Rectangle 1", "Text Box 3"];
	const span = bounds(...names.map(drawing.frame));
	const tool = await openFile(drawing.file);
	await selectObjects(tool, ...names);
	await tool.run("arrange.align-right");
	for (const name of names) {
		const frame = drawing.frame(name);
		expectFrame(objectNamed(tool, name), { ...frame, left: right(span) - frame.width });
	}
	await tool.run("arrange.align-middle");
	for (const name of names) {
		const { width, height } = drawing.frame(name);
		const aligned = { left: right(span) - width, top: centre(span).y - height / 2 };
		expectFrame(objectNamed(tool, name), { ...aligned, width, height });
	}
});

test("press.align.margin", async () => {
	const drawing = arranged(random("press.align.margin"));
	const { width, height } = drawing.frame("Rectangle 1");
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("arrange.align-right");
	await tool.run("arrange.align-bottom");
	const corner = { left: right(MARGINS) - width, top: bottom(MARGINS) - height };
	expectFrame(objectNamed(tool, "Rectangle 1"), { ...corner, width, height });
	expect(objectNamed(tool, "Rectangle 1").wrapping).toBe("in-front");
	const saved = objectNamed(await saveDocx(tool), "Rectangle 1");
	expectAxis(saved, "H", { from: "margin", align: "right" });
	expectAxis(saved, "V", { from: "margin", align: "bottom" });
});

test("press.align.page", async () => {
	const drawing = arranged(random("press.align.page"));
	const names = ["Rectangle 1", "Oval 2"];
	const tool = await openFile(drawing.file);
	await selectObjects(tool, ...names);
	await tool.run("arrange.align-to-page");
	await tool.run("arrange.align-left");
	await tool.run("arrange.align-top");
	const docx = await saveDocx(tool);
	for (const name of names) {
		expectFrame(objectNamed(tool, name), { ...drawing.frame(name), left: 0, top: 0 });
		expectAxis(objectNamed(docx, name), "H", { from: "page", align: "left" });
		expectAxis(objectNamed(docx, name), "V", { from: "page", align: "top" });
	}
});

test("press.align.distribute", async () => {
	const values = random("press.align.distribute");
	const size = values.int(20, 60);
	const top = values.int(150, 600);
	const first = values.int(80, 120);
	const second = first + size + values.int(5, 40);
	const third = second + size + values.int(80, 180);
	const tool = await newDocument();
	const names: string[] = [];
	for (const left of [first, second, third]) {
		names.push(await drawFrame(tool, "Rectangle", { left, top, width: size, height: size }));
	}
	const expectSpread = (start: number, end: number) => {
		for (const [index, name] of names.entries()) {
			const left = start + ((end - size - start) * index) / 2;
			expectFrame(objectNamed(tool, name), { left, top, width: size, height: size });
		}
	};
	await selectObjects(tool, ...names);
	await tool.run("arrange.distribute-horizontally");
	expectSpread(first, third + size);
	await tool.run("arrange.align-to-margin");
	await tool.run("arrange.distribute-horizontally");
	expectSpread(MARGINS.left, right(MARGINS));
	await tool.run("arrange.align-to-page");
	await tool.run("arrange.distribute-horizontally");
	expectSpread(PAGE.left, right(PAGE));
});

test("press.align.disabled", async () => {
	const shapes = await openFixture("shapes.docx");
	await selectObjects(shapes, "Rectangle 1", "Oval 2");
	expectDisabled(shapes, ...DISTRIBUTE);
	expectEnabled(shapes, "arrange.align-left");
	const picture = await openFixture("picture.docx");
	await selectObjects(picture, "Picture 1");
	const edges = ["left", "centre", "right", "top", "middle", "bottom", "selected"];
	expectDisabled(picture, ...edges.map((edge) => `arrange.align-${edge}`), ...DISTRIBUTE);
});
