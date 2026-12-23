import { expect, test } from "vitest";
import {
	expectFrame,
	expectNear,
	find,
	findAll,
	numberAt,
	objectNamed,
	openFile,
	openFixture,
	problemAfter,
	random,
	saveDocx,
	selectObjects,
	TOLERANCE,
} from "./support.ts";
import { arranged, expectDisabled, flagged, right } from "./support-arrange.ts";

/** A saved wrap outline's units: 21,600 across the frame and down it. */
const UNITS = 21_600;

test("press.wrap-points.move", async () => {
	const values = random("press.wrap-points.move");
	const drawing = arranged(values);
	const box = drawing.frame("Rectangle 1");
	const out = values.int(20, 90);
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("arrange.edit-wrap-points", { on: true });
	await tool.run("arrange.move-wrap-point", { point: 1, x: right(box) + out, y: box.top });
	await tool.run("arrange.edit-wrap-points", { on: false });
	expect(objectNamed(tool, "Rectangle 1").wrapping).toBe("tight");
	expectFrame(objectNamed(tool, "Rectangle 1"), { width: box.width, height: box.height });
	const saved = objectNamed(await saveDocx(tool), "Rectangle 1");
	const polygon = find(saved.xml, "wp:wrapTight/wp:wrapPolygon");
	expect(flagged(polygon, "edited"), "edited 1").toBe(true);
	const points = [...findAll(polygon, "wp:start"), ...findAll(polygon, "wp:lineTo")];
	const moved = UNITS * (1 + out / box.width);
	const corners = [
		[0, 0],
		[moved, 0],
		[UNITS, UNITS],
		[0, UNITS],
		[0, 0],
	];
	expect(points).toHaveLength(corners.length);
	for (const [index, [x = 0, y = 0]] of corners.entries()) {
		const across = (TOLERANCE.length * UNITS) / box.width;
		const down = (TOLERANCE.length * UNITS) / box.height;
		expectNear(numberAt(points[index], "x"), x, across, `the x of point ${index}`);
		expectNear(numberAt(points[index], "y"), y, down, `the y of point ${index}`);
	}
});

test("press.wrap-points.add-delete", async () => {
	const values = random("press.wrap-points.add-delete");
	const drawing = arranged(values);
	const box = drawing.frame("Rectangle 1");
	const x = values.int(box.left + 20, right(box) - 20);
	const tool = await openFile(drawing.file);
	const count = () => tool.state().wrapPoints?.length;
	await selectObjects(tool, "Rectangle 1");
	await tool.run("arrange.edit-wrap-points", { on: true });
	expect(count()).toBe(4);
	const toY = box.top - values.int(20, 60);
	await tool.run("arrange.add-wrap-point", { x, y: box.top, toX: x, toY });
	expect(count()).toBe(5);
	await tool.run("arrange.delete-wrap-point", { point: 0 });
	await tool.run("arrange.delete-wrap-point", { point: 1 });
	expect(count()).toBe(3);
	const again = () => tool.run("arrange.delete-wrap-point", { point: 0 });
	expect(await problemAfter(tool, again)).toBe("A wrap outline needs at least three points.");
	expect(count()).toBe(3);
});

test("press.wrap-points.disabled", async () => {
	const tool = await openFixture("picture.docx");
	await selectObjects(tool, "Picture 1");
	expectDisabled(tool, "arrange.edit-wrap-points", "arrange.move-wrap-point");
});
