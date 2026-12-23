import { expect, test } from "vitest";
import {
	find,
	makeDeck,
	openFile,
	openFixture,
	problemAfter,
	random,
	savePptx,
	slideAt,
} from "./support.ts";
import { isWav, on, SOUNDS, showOf, steps, wait } from "./support-show.ts";

/** A sound's name as a file would carry it: lower case letters alone, without .wav. */
const bare = (name: string) =>
	name
		.toLowerCase()
		.replace(/\.wav$/, "")
		.replace(/[^a-z]/g, "");

test("slides.transition-timing.after-alone", async () => {
	const values = random("slides.transition-timing.after-alone");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const chosen = values.int(1, deck.titles.length);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: chosen });
	await tool.run("transition.apply", { transition: "Fade" });
	// Checking After without changing its time gives 0, as the command's after says.
	await tool.run("transition.timing", { after: 0 });
	expect(slideAt(tool, chosen).transition).toMatchObject({ after: 0, onMouseClick: true });
	const saved = (await savePptx(tool)).slides[chosen - 1]?.transition;
	expect(saved?.advanceAfter).toBe(0);
	expect(saved?.xml.attributes.advClick ?? "", "p:transition's advClick").not.toMatch(
		/^(0|false)$/,
	);
});

test("slides.transition-timing.duration", async () => {
	const values = random("slides.transition-timing.duration");
	const deck = makeDeck(values);
	const chosen = values.int(1, deck.titles.length);
	const duration = values.int(1, 40) / 4;
	const tooLong = values.int(60, 120);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: chosen });
	await tool.run("transition.apply", { transition: "Fade" });
	await tool.run("transition.timing", { duration });
	expect(slideAt(tool, chosen).transition.duration).toBeCloseTo(duration, 6);
	expect((await savePptx(tool)).slides[chosen - 1]?.transition?.duration).toBeCloseTo(duration, 3);
	const problem = await problemAfter(tool, () =>
		tool.run("transition.timing", { duration: tooLong }),
	);
	expect(problem).not.toBe("");
	expect(slideAt(tool, chosen).transition).toMatchObject({ name: "Fade" });
	expect(slideAt(tool, chosen).transition.duration).toBeCloseTo(duration, 6);
});

test("slides.transition-timing.sound", async () => {
	const values = random("slides.transition-timing.sound");
	const deck = makeDeck(values);
	const chosen = values.int(1, deck.titles.length);
	const sound = values.pick(SOUNDS);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: chosen });
	await tool.run("transition.apply", { transition: "Fade" });
	await tool.run("transition.timing", { sound, loop: true });
	expect(slideAt(tool, chosen).transition).toMatchObject({ sound, loop: true });
	const pptx = await savePptx(tool);
	const slide = pptx.slides[chosen - 1];
	const start = find(slide?.transition?.xml, "p:sndAc/p:stSnd");
	expect(on(start?.attributes.loop), "p:stSnd's loop").toBe(true);
	const embedded = find(start, "p:snd");
	expect(bare(embedded?.attributes.name ?? "")).toBe(bare(sound));
	const part = pptx.related(slide?.path ?? "", embedded?.attributes["r:embed"] ?? "");
	expect(part, "the part p:snd's r:embed names").toBeDefined();
	expect(isWav(pptx.bytes(part ?? "")), `${part} is a WAV file`).toBe(true);
});

test("slides.transition-timing.advance", async () => {
	const values = random("slides.transition-timing.advance");
	const after = steps(values, [1, 4], 0.5);
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 1 });
	await tool.run("transition.timing", { after });
	await tool.run("show.from-beginning");
	await wait(tool, after - 0.1);
	expect(showOf(tool).slide).toBe(1);
	await wait(tool, 0.2);
	expect(showOf(tool).slide).toBe(2);
	await wait(tool, 5);
	expect(showOf(tool).slide).toBe(2);
});

test("slides.transition-timing.no-click", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 1 });
	await tool.run("transition.timing", { onMouseClick: false });
	await tool.run("show.from-beginning");
	await tool.run("show.click");
	expect(showOf(tool).slide).toBe(1);
	await tool.run("show.next");
	expect(showOf(tool).slide).toBe(2);
});

test("slides.transition-timing.apply-all", async () => {
	const values = random("slides.transition-timing.apply-all");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const sound = values.pick(SOUNDS);
	const after = steps(values, [1, 10], 0.5);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("transition.apply", { transition: "Fade" });
	await tool.run("transition.timing", { sound, after });
	await tool.run("transition.apply-all");
	for (const slide of tool.state().slides.slice(1)) {
		expect(slide.transition).toMatchObject({
			name: "Fade",
			duration: expect.closeTo(0.7, 3),
			sound,
			onMouseClick: true,
			after: expect.closeTo(after, 6),
		});
	}
});
