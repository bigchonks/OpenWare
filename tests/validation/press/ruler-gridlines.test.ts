import { expect, test } from "vitest";
import {
	dialogSettings,
	expectFrame,
	expectNear,
	expectSettings,
	makeDocument,
	makeLine,
	numberAt,
	objectNamed,
	openFile,
	openFixture,
	random,
	saveDocx,
	selectObjects,
	setting,
	word,
} from "./support.ts";
import { expectDisabled, fileOf } from "./support-pages.ts";

test("press.ruler-gridlines.ruler", async () => {
	const tool = await openFile(makeDocument(random("press.ruler-gridlines.ruler")).file);
	expect(tool.state().rulers).toBe(false);
	await tool.run("view.ruler");
	expect(tool.state().rulers).toBe(true);
	expectDisabled(tool, ["view.ruler"], false);
	await tool.run("view.outline");
	expectDisabled(tool, ["view.ruler"]);
	await tool.run("view.print-layout");
	expectDisabled(tool, ["view.ruler"], false);
	expect(tool.state().rulers).toBe(true);
});

test("press.ruler-gridlines.gridlines", async () => {
	const tool = await openFile(makeDocument(random("press.ruler-gridlines.gridlines")).file);
	const shown = async () => (await dialogSettings(tool, "view.grid-settings")).displayGridlines;
	await tool.run("view.web-layout");
	expect(tool.state().gridlines).toBe(false);
	await tool.run("view.gridlines");
	expect(tool.state().gridlines).toBe(true);
	expect(tool.state().view).toBe("print-layout");
	expect(await shown()).toBe(true);
	await tool.run("view.gridlines");
	expect(tool.state().gridlines).toBe(false);
	expect(tool.state().undo).toEqual([]);
});

test("press.ruler-gridlines.snap", async () => {
	const values = random("press.ruler-gridlines.snap");
	const step = 36;
	// Dropped well inside a cell of the grid, and far from the page's margins and centre and from
	// the paragraph, whose guides would draw it.
	const drop = (first: number) => step * (first + values.int(0, 1)) + values.pick([-12, -9, 9, 12]);
	const [left, top] = [drop(4), drop(6)];
	const move = { x: values.int(12, 20), y: values.int(8, 16) };
	const size = { width: 90, height: 60 };
	const rectangle = {
		...{ name: "Rectangle 1", fill: "accent1", ...size },
		...{ left: left - move.x, top: top - move.y },
	};
	const blocks = [{ text: [{ object: rectangle }, word(values)] }];
	const tool = await openFile(fileOf(values, { blocks }));
	await selectObjects(tool, "Rectangle 1");
	await tool.run("view.grid-settings", {
		...{ useMargins: false, horizontalOrigin: 0, verticalOrigin: 0 },
		...{ horizontalSpacing: step, verticalSpacing: step, snapToGrid: true },
	});
	const [x, y] = [rectangle.left + 45, rectangle.top + 30];
	await tool.run("object.drag", { x, y, toX: x + move.x, toY: y + move.y });
	expectFrame(objectNamed(tool, "Rectangle 1"), {
		...size,
		left: step * Math.round(left / step),
		top: step * Math.round(top / step),
	});
});

test("press.ruler-gridlines.saved", async () => {
	const values = random("press.ruler-gridlines.saved");
	const [across, down] = [values.int(10, 40), values.int(10, 40)];
	const tool = await openFile(makeLine(values).file);
	await tool.run("view.grid-settings", { horizontalSpacing: across, verticalSpacing: down });
	const saved = await saveDocx(tool);
	const written = (name: string) => numberAt(setting(saved, name), "w:val");
	expect(written("w:drawingGridHorizontalSpacing")).toBe(across * 20);
	expect(written("w:drawingGridVerticalSpacing")).toBe(down * 20);
	const again = await openFile(await tool.save());
	const opened = await dialogSettings(again, "view.grid-settings");
	expectNear(Number(opened.horizontalSpacing), across, 0.1, "Horizontal spacing");
	expectNear(Number(opened.verticalSpacing), down, 0.1, "Vertical spacing");
});

test("press.ruler-gridlines.settings", async () => {
	const tool = await openFixture("fox.docx");
	await expectSettings(tool, "press.ruler-gridlines");
	expect(await dialogSettings(tool, "view.grid-settings")).toMatchObject({
		...{ horizontalSpacing: 9, verticalSpacing: 9, useMargins: true },
	});
});
