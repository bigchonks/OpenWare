import { expect, test } from "vitest";
import {
	makeDeck,
	openFile,
	random,
	type Slides,
	savePptx,
	slideNames,
} from "../validation/slides/support.ts";

// Work on a long presentation, for the time each command takes (docs/harness.md#speed). A test
// checks just enough to know that the command did its work: the validation tests check the rest.

const SLIDES = 150;

const talk = (name: string): Promise<Slides> =>
	openFile(makeDeck(random(name), { slides: SLIDES, shapes: 12 }).file);

test("speed: open and save", async () => {
	const tool = await talk("speed.open");
	expect((await savePptx(tool)).slides).toHaveLength(SLIDES);
});

test("speed: save as PDF", async () => {
	const tool = await talk("speed.pdf");
	expect((await tool.save({ format: "pdf" })).bytes.length).toBeGreaterThan(0);
});

test("speed: slides are added, moved through and removed", async () => {
	const tool = await talk("speed.slides");
	await tool.run("slide.select", { slide: SLIDES });
	await tool.run("slide.new");
	await tool.run("edit.undo");
	expect(slideNames(tool)).toHaveLength(SLIDES);
});

test("speed: objects are copied and pasted", async () => {
	const tool = await talk("speed.objects");
	await tool.run("slide.select", { slide: 3 });
	await tool.run("select.all");
	await tool.run("edit.copy");
	for (let time = 0; time < 5; time++) await tool.run("edit.paste");
	expect(slideNames(tool)).toHaveLength(SLIDES);
});
