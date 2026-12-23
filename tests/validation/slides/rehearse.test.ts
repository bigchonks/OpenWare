import { expect, test } from "vitest";
import { dialogSettings, makeDeck, openFile, openFixture, random, savePptx } from "./support.ts";
import { clock, showOf, wait } from "./support-show.ts";

const SAVE_TIMINGS = "Do you want to save the new slide timings?";

test("slides.rehearse.record", async () => {
	const values = random("slides.rehearse.record");
	const deck = makeDeck(values);
	const times = deck.titles.map(() => values.int(1, 6));
	const total = times.reduce((sum, time) => sum + time, 0);
	const tool = await openFile(deck.file);
	await tool.run("show.rehearse");
	expect(showOf(tool).slide).toBe(1);
	for (const [index, time] of times.entries()) {
		await wait(tool, time);
		if (index < times.length - 1) await tool.run("show.next");
	}
	await expect(tool.run("show.next")).rejects.toThrow(
		`The total time for the slide show was ${clock(total)}. ${SAVE_TIMINGS}`,
	);
	await tool.run("show.next", { timings: "yes" });
	expect(tool.state().show).toBeNull();
	expect(
		tool.state().slides.map(({ transition }) => [transition.after, transition.onMouseClick]),
	).toEqual(times.map((time) => [time, true]));
	const saved = (await savePptx(tool)).slides.map((slide) => slide.transition);
	expect(saved.map((transition) => transition?.advanceAfter)).toEqual(times);
	expect(saved.map((transition) => transition?.advanceOnClick)).toEqual(times.map(() => true));
});

test("slides.rehearse.discard", async () => {
	const values = random("slides.rehearse.discard");
	const after = values.int(3, 8);
	const rehearsed = values.int(1, after - 1);
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 1 });
	await tool.run("transition.timing", { after });
	await tool.run("show.rehearse");
	await wait(tool, rehearsed);
	await expect(tool.run("show.end")).rejects.toThrow(SAVE_TIMINGS);
	await tool.run("show.end", { timings: "no" });
	expect(tool.state().show).toBeNull();
	expect(tool.state().slides.map((slide) => slide.transition.after)).toEqual([after, null, null]);
});

test("slides.rehearse.pause", async () => {
	const values = random("slides.rehearse.pause");
	const before = values.int(1, 5);
	const paused = values.int(1, 9);
	const after = values.int(1, 5);
	const repeated = values.int(1, 9);
	const tool = await openFixture("deck.pptx");
	await tool.run("show.rehearse");
	await wait(tool, before);
	await tool.run("show.rehearse-pause", { on: true });
	await wait(tool, paused);
	await tool.run("show.rehearse-pause", { on: false });
	await wait(tool, after);
	expect(showOf(tool).rehearsal?.slide).toBe(clock(before + after));
	await tool.run("show.rehearse-repeat");
	await wait(tool, repeated);
	expect(showOf(tool).rehearsal?.slide).toBe(clock(repeated));
	expect(showOf(tool).slide).toBe(1);
});

test("slides.rehearse.use-timings", async () => {
	const values = random("slides.rehearse.use-timings");
	const after = values.int(1, 4);
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 1 });
	await tool.run("transition.timing", { after });
	await tool.run("show.use-timings", { on: false });
	await tool.run("show.from-beginning");
	await wait(tool, after + 1);
	expect(showOf(tool).slide).toBe(1);
	await tool.run("show.end");
	expect((await dialogSettings(tool, "show.set-up")).advance).toBe("manual");
	await tool.run("show.use-timings", { on: true });
	await tool.run("show.from-beginning");
	await wait(tool, after + 1);
	expect(showOf(tool).slide).toBe(2);
});
