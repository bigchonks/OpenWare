import { expect, test } from "vitest";
import {
	expectFrame,
	expectNear,
	objectNamed,
	openFile,
	openFixture,
	type Press,
	random,
	saveDocx,
	selectObjects,
	TOLERANCE,
} from "./support.ts";
import { arranged, centre, expectAngle, expectDisabled, pictured } from "./support-arrange.ts";

const savedBox = async (tool: Press) => objectNamed(await saveDocx(tool), "Rectangle 1");

test("press.rotate.right-left", async () => {
	const drawing = arranged(random("press.rotate.right-left"));
	const box = drawing.frame("Rectangle 1");
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("arrange.rotate-right");
	expectNear((await savedBox(tool)).rotation, 90, 0.1, "rot after Rotate Right 90°");
	expectNear(objectNamed(tool, "Rectangle 1").rotation, 90, 0.1, "the rotation after it");
	await tool.run("arrange.rotate-left");
	await tool.run("arrange.rotate-left");
	const turned = objectNamed(tool, "Rectangle 1");
	expectNear(turned.rotation, 270, 0.1, "the rotation at the end");
	expectFrame(turned, box);
});

test("press.rotate.flip", async () => {
	const values = random("press.rotate.flip");
	const drawing = arranged(values);
	const rotation = values.int(5, 85);
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("arrange.flip-horizontal");
	const first = await savedBox(tool);
	expect([first.flipH, first.flipV]).toEqual([true, false]);
	await tool.run("arrange.flip-vertical");
	const second = await savedBox(tool);
	expect([second.flipH, second.flipV]).toEqual([true, true]);
	await tool.run("object.size", { rotation });
	await tool.run("arrange.flip-horizontal");
	const last = await savedBox(tool);
	expect([last.flipH, last.flipV]).toEqual([false, true]);
	expectNear(last.rotation, 360 - rotation, 0.1, "rot at the end");
});

test("press.rotate.handle", async () => {
	const values = random("press.rotate.handle");
	const drawing = arranged(values);
	const middle = centre(drawing.frame("Rectangle 1"));
	const toward = (degrees: number, radius: number) => ({
		toX: middle.x + radius * Math.sin((degrees * Math.PI) / 180),
		toY: middle.y - radius * Math.cos((degrees * Math.PI) / 180),
	});
	const first = values.int(1, 359);
	const step = values.int(1, 23) * 15;
	const near = step + values.int(1, 5) * values.pick([-1, 1]);
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run("object.rotate-drag", toward(first, 100));
	expectAngle(objectNamed(tool, "Rectangle 1").rotation, first, 0.5, "after the first drag");
	await tool.run("object.rotate-drag", { ...toward(near, 90), shift: true });
	const turned = objectNamed(tool, "Rectangle 1");
	expectAngle(turned.rotation, step, 0.1, "after the drag with Shift");
	expectNear(centre(turned).x, middle.x, TOLERANCE.length, "the centre's x");
	expectNear(centre(turned).y, middle.y, TOLERANCE.length, "the centre's y");
});

test("press.rotate.keys", async () => {
	const values = random("press.rotate.keys");
	const drawing = arranged(values);
	const names = ["Rectangle 1", "Oval 2"];
	const presses = values.int(2, 4);
	const back = values.int(presses + 1, presses + 4);
	const tool = await openFile(drawing.file);
	await selectObjects(tool, ...names);
	for (let press = 0; press < presses; press++) {
		await tool.run("object.rotate-step", { direction: "right" });
	}
	for (const name of names) {
		expectNear(objectNamed(tool, name).rotation, presses * 15, 0.1, `${name} after Right Arrow`);
	}
	for (let press = 0; press < back; press++) {
		await tool.run("object.rotate-step", { direction: "left" });
	}
	for (const name of names) {
		const turned = objectNamed(tool, name);
		expectNear(turned.rotation, 360 + (presses - back) * 15, 0.1, `${name} after Left Arrow`);
		expectFrame(turned, drawing.frame(name));
	}
});

test("press.rotate.kinds", async () => {
	const tool = await openFile(pictured(random("press.rotate.kinds")).file);
	await selectObjects(tool, "Picture 1");
	await tool.run("arrange.rotate-right");
	const picture = objectNamed(tool, "Picture 1");
	expectNear(picture.rotation, 90, 0.1, "Picture 1's rotation");
	expect(picture.wrapping).toBe("in-line");
	const chart = await openFixture("chart.docx");
	await selectObjects(chart, "Chart 1");
	expectDisabled(
		chart,
		"arrange.rotate-right",
		"arrange.rotate-left",
		"arrange.flip-vertical",
		"arrange.flip-horizontal",
	);
});
