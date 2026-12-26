import { expect, test } from "vitest";
import {
	dialogSettings,
	expectFrame,
	find,
	type MadeShape,
	makeDeck,
	objectNamed,
	openFile,
	openFixture,
	random,
	type Slides,
	savePptx,
} from "./support.ts";
import { expectSettings } from "./support-files.ts";

// Content scales by one factor both ways and is centred on the new slide, from 960 x 540 pt.

/** Expects slide 3's shapes scaled by `scale` from the slide's top-left corner, then moved by `dx` and `dy`. */
function expectScaled(
	tool: Slides,
	shapes: readonly MadeShape[],
	scale: number,
	[dx, dy]: readonly [number, number],
): void {
	for (const shape of shapes) {
		expectFrame(objectNamed(tool, shape.name, 3), {
			left: shape.left * scale + dx,
			top: shape.top * scale + dy,
			width: shape.width * scale,
			height: shape.height * scale,
		});
	}
}

test("slides.slide-size.ensure-fit", async () => {
	const deck = makeDeck(random("slides.slide-size.ensure-fit"));
	const tool = await openFile(deck.file);
	await tool.run("design.slide-size-standard", { fit: "ensure-fit" });
	expect(tool.state().presentation.size).toEqual({ width: 720, height: 540 });
	// 75%, the smaller of 720 / 960 and 540 / 540: 720 x 405 pt of content, 67.5 pt from the top.
	expectScaled(tool, deck.shapes, 0.75, [0, 67.5]);
});

test("slides.slide-size.maximise", async () => {
	const deck = makeDeck(random("slides.slide-size.maximise"));
	const tool = await openFile(deck.file);
	await tool.run("design.slide-size-standard", { fit: "maximise" });
	expect(tool.state().presentation.size).toEqual({ width: 720, height: 540 });
	// 100%, the larger ratio: 960 pt of content centred across 720 pt.
	expectScaled(tool, deck.shapes, 1, [-120, 0]);
});

test("slides.slide-size.no-objects", async () => {
	const tool = await openFixture("blank.pptx");
	await tool.run("design.slide-size-standard");
	expect(tool.state().presentation.size).toEqual({ width: 720, height: 540 });
	const pptx = await savePptx(tool);
	const size = find(pptx.xml(pptx.main), "p:sldSz")?.attributes;
	expect([size?.cx, size?.cy, size?.type]).toEqual(["9144000", "6858000", "screen4x3"]);
});

test("slides.slide-size.custom", async () => {
	const values = random("slides.slide-size.custom");
	const deck = makeDeck(values);
	// A 16:9 size other than 960 x 540 pt.
	const step = values.pick([20, 25, 30, 35, 40, 45, 50, 55, 65, 70, 75, 80, 90, 100]);
	const [width, height] = [16 * step, 9 * step];
	const tool = await openFile(deck.file);
	await tool.run("design.slide-size", { slidesFor: "Custom", width, height });
	expect(tool.state().presentation.size).toEqual({ width, height });
	expectScaled(tool, deck.shapes, width / 960, [0, 0]);
});

test("slides.slide-size.portrait", async () => {
	const tool = await openFixture("blank.pptx");
	await tool.run("design.slide-size", { orientation: "portrait" });
	expect(tool.state().presentation.size).toEqual({ width: 540, height: 960 });
	const pptx = await savePptx(tool);
	const size = find(pptx.xml(pptx.main), "p:sldSz")?.attributes;
	expect([size?.cx, size?.cy]).toEqual(["6858000", "12192000"]);
});

test("slides.slide-size.settings", async () => {
	const tool = await openFile(makeDeck(random("slides.slide-size.settings")).file);
	await expectSettings(tool, "slides.slide-size");
	const chosen = await dialogSettings(tool, "design.slide-size", {
		slidesFor: "On-screen Show (4:3)",
	});
	expect([chosen.width, chosen.height]).toEqual([720, 540]);
	const typed = await dialogSettings(tool, "design.slide-size", { width: 1000 });
	expect(typed.slidesFor).toBe("Custom");
});
