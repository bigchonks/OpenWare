import { expect, test } from "vitest";
import {
	expectNear,
	makeDeck,
	openFile,
	openFixture,
	random,
	savePptx,
	selectSlides,
	slideAt,
	TOLERANCE,
} from "./support.ts";
import { on, previewOf, showOf, steps, wait } from "./support-show.ts";

/** Push's directions besides its default From Bottom, each with the dir PowerPoint saves for it. */
const PUSH_FROM = { "From Left": "r", "From Right": "l", "From Top": "d" } as const;

test("slides.transitions.fade", async () => {
	const values = random("slides.transitions.fade");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const chosen = values.int(1, deck.titles.length);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: chosen });
	await tool.run("transition.apply", { transition: "Fade" });
	expect(slideAt(tool, chosen).transition).toMatchObject({
		name: "Fade",
		options: ["Smoothly"],
		duration: expect.closeTo(0.7, 3),
		onMouseClick: true,
		after: null,
	});
	const pptx = await savePptx(tool);
	pptx.slides.forEach((slide, index) => {
		if (index + 1 !== chosen) {
			expect(slide.transition, `slide ${index + 1}'s p:transition`).toBeNull();
			return;
		}
		expect(slide.transition?.effect).toBe("p:fade");
		expect(slide.transition?.duration).toBeCloseTo(0.7, 3);
		expect(slide.transition?.advanceOnClick).toBe(true);
	});
});

test("slides.transitions.slides", async () => {
	const values = random("slides.transitions.slides");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const [kept, cleared] = values.shuffle(deck.titles.map((_, index) => index + 1));
	if (kept === undefined || cleared === undefined) throw new Error("The deck has two slides");
	const tool = await openFile(deck.file);
	await selectSlides(tool, ...[kept, cleared].sort((a, b) => a - b));
	await tool.run("transition.apply", { transition: "Push" });
	await tool.run("slide.select", { slide: cleared });
	await tool.run("transition.apply", { transition: "None" });
	expect(tool.state().slides.map((slide) => slide.transition.name)).toEqual(
		deck.titles.map((_, index) => (index + 1 === kept ? "Push" : "None")),
	);
	expect(slideAt(tool, kept).transition.options).toEqual(["From Bottom"]);
	const pptx = await savePptx(tool);
	pptx.slides.forEach((slide, index) => {
		if (index + 1 === kept) {
			expect(slide.transition?.effect).toBe("p:push");
			expect(slide.transition?.options.dir).toBe("u");
		} else expect(slide.transition?.effect ?? "", `slide ${index + 1}'s transition`).toBe("");
	});
});

test("slides.transitions.options", async () => {
	const values = random("slides.transitions.options");
	const deck = makeDeck(values);
	const chosen = values.int(1, deck.titles.length);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: chosen });
	expect(tool.state().disabled).toContain("transition.effect-option");
	await tool.run("transition.apply", { transition: "Fade" });
	expect(tool.state().disabled).not.toContain("transition.effect-option");
	await tool.run("transition.effect-option", { option: "Through Black" });
	const saved = (await savePptx(tool)).slides[chosen - 1]?.transition;
	expect(saved?.effect).toBe("p:fade");
	expect(on(saved?.options.thruBlk), "p:fade's thruBlk").toBe(true);
	await tool.run("transition.apply", { transition: "Honeycomb" });
	expect(slideAt(tool, chosen).transition.name).toBe("Honeycomb");
	expect(tool.state().disabled).toContain("transition.effect-option");
});

test("slides.transitions.apply-all", async () => {
	const values = random("slides.transitions.apply-all");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const option = values.pick(Object.keys(PUSH_FROM) as (keyof typeof PUSH_FROM)[]);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("transition.apply", { transition: "Push" });
	await tool.run("transition.effect-option", { option });
	await tool.run("transition.apply-all");
	for (const slide of tool.state().slides) {
		expect(slide.transition).toMatchObject({ name: "Push", options: [option] });
	}
	const pptx = await savePptx(tool);
	expect(pptx.slides.map((slide) => slide.transition?.effect)).toEqual(
		deck.titles.map(() => "p:push"),
	);
	expect(pptx.slides.map((slide) => slide.transition?.options.dir)).toEqual(
		deck.titles.map(() => PUSH_FROM[option]),
	);
});

test("slides.transitions.play", async () => {
	const values = random("slides.transitions.play");
	// The first look comes this far into Fade's 0.7 s, in eighths of a second; the second at 0.75 s.
	const first = steps(values, [0.125, 0.625], 0.125);
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 2 });
	await tool.run("transition.apply", { transition: "Fade" });
	const before = tool.state().slides;
	await tool.run("transition.preview");
	expect(previewOf(tool).kind).toBe("transition");
	await wait(tool, first);
	expectNear(previewOf(tool).transition ?? undefined, first / 0.7, TOLERANCE.share, "Preview");
	await wait(tool, 0.75 - first);
	expect(tool.state().preview).toBeNull();
	expect(tool.state().slides).toEqual(before);
	await tool.run("show.from-beginning");
	expect(showOf(tool).slide).toBe(1);
	await tool.run("show.next");
	expect(showOf(tool).slide).toBe(2);
	await wait(tool, first);
	expectNear(showOf(tool).transition ?? undefined, first / 0.7, TOLERANCE.share, "Fade");
	await wait(tool, 0.75 - first);
	expect(showOf(tool).transition).toBeNull();
});

test("slides.transitions.existing", async () => {
	const values = random("slides.transitions.existing");
	const first = steps(values, [0.25, 0.75], 0.125);
	const tool = await openFixture("newsflash.pptx");
	await tool.run("slide.select", { slide: 2 });
	expect(slideAt(tool, 2).transition.name).toBe("Existing");
	expect(tool.state().disabled).toContain("transition.effect-option");
	await tool.run("show.from-beginning");
	await tool.run("show.next");
	expect(showOf(tool).slide).toBe(2);
	await wait(tool, first);
	expectNear(showOf(tool).transition ?? undefined, first, TOLERANCE.share, "the 1.0 s transition");
	await wait(tool, 1 - first);
	expect(showOf(tool).transition).toBeNull();
	await tool.run("show.end");
	expect((await savePptx(tool)).slides[1]?.transition?.effect).toBe("p:newsflash");
});
