import { expect, test } from "vitest";
import { makeDeck, openFile, openFixture, random } from "./support.ts";
import { clock, showOf, wait } from "./support-show.ts";

test("slides.presenter-view.open", async () => {
	const deck = makeDeck(random("slides.presenter-view.open"));
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	await tool.run("show.presenter-view");
	expect(showOf(tool)).toMatchObject({
		mode: "presenter",
		slide: 2,
		status: "Slide 2 of 3",
		presenter: { next: 3, notes: deck.notes },
	});
	await tool.run("show.next");
	expect(showOf(tool)).toMatchObject({
		mode: "presenter",
		slide: 3,
		status: "Slide 3 of 3",
		presenter: { next: null, notes: "" },
	});
});

test("slides.presenter-view.timer", async () => {
	const values = random("slides.presenter-view.timer");
	const [running, paused, resumed] = [values.int(2, 9), values.int(1, 9), values.int(1, 9)];
	const tool = await openFixture("deck.pptx");
	await tool.run("show.presenter-view");
	const timer = () => showOf(tool).presenter?.timer;
	await wait(tool, running);
	expect(timer()).toBe(clock(running));
	await tool.run("show.timer", { action: "pause" });
	await wait(tool, paused);
	expect(timer()).toBe(clock(running));
	await tool.run("show.timer", { action: "resume" });
	await wait(tool, resumed);
	expect(timer()).toBe(clock(running + resumed));
	await tool.run("show.timer", { action: "reset" });
	expect(timer()).toBe(clock(0));
});

test("slides.presenter-view.hide", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 2 });
	await tool.run("show.presenter-view");
	expect(showOf(tool)).toMatchObject({ mode: "presenter", slide: 2 });
	await tool.run("show.presenter-view", { on: false });
	expect(showOf(tool)).toMatchObject({ mode: "full", slide: 2, screen: "slide", presenter: null });
	await tool.run("show.end");
	expect(tool.state().show).toBeNull();
	expect(tool.state().current).toBe(2);
});
