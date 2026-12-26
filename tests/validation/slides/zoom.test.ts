import { expect, test } from "vitest";
import { dialogSettings, numbers, openFixture, random } from "./support.ts";

const PRESETS = [400, 200, 150, 100, 66, 50, 33];

test("slides.zoom.dialog", async () => {
	const values = random("slides.zoom.dialog");
	const tool = await openFixture("deck.pptx");
	const percent = values.pick(PRESETS.filter((each) => each !== tool.state().zoom.percent));
	await tool.run("view.zoom", { percent });
	expect(tool.state().zoom).toMatchObject({ percent, fit: false });
	expect(await dialogSettings(tool, "view.zoom")).toMatchObject({ fit: false, percent });
});

test("slides.zoom.steps", async () => {
	const values = random("slides.zoom.steps");
	// A zoom between two multiples of 10, with three steps down from the one above it still at 10 % or more.
	const percent = values.pick(numbers(31, 389).filter((each) => each % 10 !== 0));
	const above = Math.floor(percent / 10) * 10 + 10;
	const tool = await openFixture("deck.pptx");
	await tool.run("view.zoom", { percent });
	const read: number[] = [];
	for (const command of ["view.zoom-in", "view.zoom-out", "view.zoom-out", "view.zoom-out"]) {
		await tool.run(command);
		read.push(tool.state().zoom.percent);
	}
	expect(read).toEqual([above, above - 10, above - 20, above - 30]);
});

test("slides.zoom.limits", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("view.zoom", { percent: 400 });
	await tool.run("view.zoom-in");
	expect(tool.state().zoom.percent).toBe(400);
	await tool.run("view.zoom", { percent: 10 });
	await tool.run("view.zoom-out");
	expect(tool.state().zoom.percent).toBe(10);
});

test("slides.zoom.fit", async () => {
	const values = random("slides.zoom.fit");
	const tool = await openFixture("deck.pptx");
	const opened = tool.state().zoom;
	expect(opened.fit).toBe(true);
	const percent = values.pick(numbers(10, 400).filter((each) => each !== opened.percent));
	await tool.run("view.zoom", { percent });
	expect(tool.state().zoom).toMatchObject({ percent, fit: false });
	await tool.run("view.fit");
	expect(tool.state().zoom).toMatchObject({ percent: opened.percent, fit: true });
	expect((await dialogSettings(tool, "view.zoom")).fit).toBe(true);
	await tool.run("view.zoom", { percent });
	await tool.run("view.zoom", { fit: true });
	expect(tool.state().zoom).toMatchObject({ percent: opened.percent, fit: true });
});

test("slides.zoom.settings", async () => {
	const values = random("slides.zoom.settings");
	const tool = await openFixture("deck.pptx");
	const { percent } = tool.state().zoom;
	expect(await dialogSettings(tool, "view.zoom")).toMatchObject({ fit: true, percent });
	expect((await dialogSettings(tool, "view.zoom", { fit: false })).fit).toBe(false);
	const typed = values.pick(numbers(10, 400).filter((each) => each !== percent));
	expect(await dialogSettings(tool, "view.zoom", { percent: typed })).toMatchObject({
		percent: typed,
		fit: false,
	});
	expect(await dialogSettings(tool, "view.zoom", { percent: 66 })).toMatchObject({
		percent: 66,
		fit: false,
	});
});
