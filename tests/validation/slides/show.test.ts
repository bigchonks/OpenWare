import { expect, test } from "vitest";
import { makeDeck, numbers, openFile, openFixture, random } from "./support.ts";
import { drawn, effectOn, FADE, madeDeck, showOf } from "./support-show.ts";

test("slides.show.beginning", async () => {
	const values = random("slides.show.beginning");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const count = deck.titles.length;
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: values.int(2, count) });
	await tool.run("show.from-beginning");
	expect(showOf(tool)).toMatchObject({ mode: "full", slide: 1, screen: "slide" });
	for (const position of numbers(2, count)) {
		await tool.run("show.next");
		expect(showOf(tool)).toMatchObject({ slide: position, screen: "slide" });
	}
	await tool.run("show.next");
	expect(showOf(tool).screen).toBe("end");
	await tool.run("show.next");
	expect(tool.state().show).toBeNull();
	expect(tool.state().current).toBe(count);
});

test("slides.show.current", async () => {
	const values = random("slides.show.current");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const chosen = values.int(2, deck.titles.length);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: chosen });
	await tool.run("show.from-current");
	expect(showOf(tool)).toMatchObject({ slide: chosen, screen: "slide" });
	for (const position of numbers(1, chosen - 1).reverse()) {
		await tool.run("show.previous");
		expect(showOf(tool).slide).toBe(position);
	}
	await tool.run("show.previous");
	expect(showOf(tool)).toMatchObject({ slide: 1, screen: "slide" });
	await tool.run("show.end");
	expect(tool.state().show).toBeNull();
	expect(tool.state().current).toBe(1);
});

test("slides.show.hidden", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 2 });
	await tool.run("slide.hide", { on: true });
	await tool.run("slide.select", { slide: 1 });
	await tool.run("show.from-beginning");
	expect(showOf(tool).slide).toBe(1);
	await tool.run("show.next");
	expect(showOf(tool).slide).toBe(3);
	await tool.run("show.go-to", { slide: 2 });
	expect(showOf(tool)).toMatchObject({ slide: 2, screen: "slide" });
	await tool.run("show.previous");
	expect(showOf(tool).slide).toBe(1);
});

test("slides.show.jump", async () => {
	const { deck, box } = madeDeck(random("slides.show.jump"));
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FADE);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("show.from-beginning");
	expect(showOf(tool).slide).toBe(1);
	await tool.run("show.last");
	expect(showOf(tool)).toMatchObject({ slide: 3, step: 0, steps: 1 });
	await tool.run("show.next");
	expect(showOf(tool)).toMatchObject({ slide: 3, step: 1 });
	await tool.run("show.first");
	expect(showOf(tool).slide).toBe(1);
	await tool.run("show.go-to", { slide: 3 });
	expect(showOf(tool)).toMatchObject({ slide: 3, step: 0, steps: 1 });
	expect(drawn(tool, box.name).opacity).toBe(0);
});

test("slides.show.blank", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 2 });
	await tool.run("show.from-current");
	const screens: string[] = [];
	for (const command of [
		"show.black-screen",
		"show.black-screen",
		"show.white-screen",
		"show.white-screen",
	]) {
		await tool.run(command);
		expect(showOf(tool).slide, `the slide after ${command}`).toBe(2);
		screens.push(showOf(tool).screen);
	}
	expect(screens).toEqual(["black", "slide", "white", "slide"]);
});

test("slides.show.editing", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 1 });
	await tool.run("show.from-beginning");
	expect(tool.state().disabled).toContain("slide.new");
	await tool.run("slide.new").catch(() => undefined);
	expect(tool.state().slides).toHaveLength(3);
	await tool.run("show.end");
	expect(tool.state().show).toBeNull();
	expect(tool.state().disabled).not.toContain("slide.new");
	expect(tool.state().slides).toHaveLength(3);
});
