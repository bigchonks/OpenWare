import { expect, test } from "vitest";
import {
	expectFrame,
	objectNamed,
	objectNames,
	openFile,
	openFixture,
	random,
	saveDocx,
	selectObjects,
} from "./support.ts";
import { arranged, expectDisabled, expectEnabled, flagged, savedOrder } from "./support-arrange.ts";

// The names are shapes.docx's, but their drawing order is drawn from the run's seed: the back,
// the middle and the front object stand for Rectangle 1, Oval 2 and Text Box 3.

test("press.arrange.front", async () => {
	const drawing = arranged(random("press.arrange.front"));
	const [back, middle, front] = drawing.order;
	const tool = await openFile(drawing.file);
	await selectObjects(tool, back);
	await tool.run("arrange.bring-forward");
	expect(objectNames(tool)).toEqual([middle, back, front]);
	await tool.run("arrange.bring-to-front");
	expect(objectNames(tool)).toEqual([middle, front, back]);
	expect(savedOrder(await saveDocx(tool))).toEqual([middle, front, back]);
	await selectObjects(tool, front);
	await tool.run("arrange.bring-forward");
	expect(objectNames(tool)).toEqual([middle, back, front]);
});

test("press.arrange.back", async () => {
	const drawing = arranged(random("press.arrange.back"));
	const [back, middle, front] = drawing.order;
	const tool = await openFile(drawing.file);
	await selectObjects(tool, front);
	await tool.run("arrange.send-backward");
	expect(objectNames(tool)).toEqual([back, front, middle]);
	await tool.run("arrange.send-to-back");
	expect(objectNames(tool)).toEqual([front, back, middle]);
	await tool.run("arrange.send-backward").catch(() => undefined);
	expect(objectNames(tool)).toEqual([front, back, middle]);
	expect(objectNamed(tool, front).wrapping).toBe("in-front");
});

test("press.arrange.text", async () => {
	const drawing = arranged(random("press.arrange.text"));
	const [back, middle, front] = drawing.order;
	const tool = await openFile(drawing.file);
	await selectObjects(tool, middle);
	await tool.run("arrange.send-behind-text");
	expect(objectNamed(tool, middle).wrapping).toBe("behind");
	expect(objectNames(tool)).toEqual([middle, back, front]);
	expect(flagged(objectNamed(await saveDocx(tool), middle).xml, "behindDoc")).toBe(true);
	await tool.run("arrange.bring-in-front-of-text");
	expect(objectNamed(tool, middle).wrapping).toBe("in-front");
	expect(objectNames(tool)).toEqual([back, middle, front]);
	expect(flagged(objectNamed(await saveDocx(tool), middle).xml, "behindDoc")).toBe(false);
});

test("press.arrange.several", async () => {
	const drawing = arranged(random("press.arrange.several"));
	const [back, middle, front] = drawing.order;
	const tool = await openFile(drawing.file);
	await selectObjects(tool, back, middle);
	await tool.run("arrange.bring-to-front");
	expect(objectNames(tool)).toEqual([front, back, middle]);
	for (const name of drawing.order) expectFrame(objectNamed(tool, name), drawing.frame(name));
});

test("press.arrange.disabled", async () => {
	const commands = [
		"arrange.bring-forward",
		"arrange.bring-to-front",
		"arrange.send-backward",
		"arrange.send-to-back",
		"arrange.send-behind-text",
	];
	const tool = await openFixture("picture.docx");
	await selectObjects(tool, "Picture 1");
	expectDisabled(tool, ...commands);
	await tool.run("arrange.wrap", { style: "square" });
	expectEnabled(tool, ...commands);
});
