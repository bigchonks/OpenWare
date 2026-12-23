import { expect, test } from "vitest";
import { openFile, random, savePptx, word } from "./support.ts";
import {
	drawn,
	effectOn,
	effectsOf,
	FADE,
	FLY_IN,
	madeDeck,
	SPIN,
	showOf,
	steps,
	wait,
} from "./support-show.ts";

test("slides.animation-extras.add", async () => {
	const { deck, box } = madeDeck(random("slides.animation-extras.add"));
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FADE);
	await tool.run("animation.add", { ...SPIN });
	expect(
		effectsOf(tool, 3).map(({ object, effect, start, step }) => ({ object, effect, start, step })),
	).toEqual([
		{ object: box.name, effect: "Fade", start: "On Click", step: 1 },
		{ object: box.name, effect: "Spin", start: "On Click", step: 2 },
	]);
	const saved = (await savePptx(tool)).slides[2]?.animations ?? [];
	expect(
		saved.map(({ shape, presetClass, presetId }) => ({ shape, presetClass, presetId })),
	).toEqual([
		{ shape: box.name, presetClass: "entr", presetId: 10 },
		{ shape: box.name, presetClass: "emph", presetId: 8 },
	]);
});

test("slides.animation-extras.trigger", async () => {
	const values = random("slides.animation-extras.trigger");
	const { deck, box, circle } = madeDeck(values);
	const bookmark = word(values, [box.name, circle.name, ...deck.titles]);
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FADE);
	// On Bookmark is disabled while the slide's media have no bookmarks: choosing one changes nothing.
	await tool.run("animation.trigger", { bookmark }).catch(() => undefined);
	expect(effectsOf(tool, 3)[0]?.trigger ?? null, "Fade's trigger after On Bookmark").toBeNull();
	await tool.run("animation.trigger", { object: circle.name });
	expect(effectsOf(tool, 3)[0]?.trigger).toEqual({ kind: "object", name: circle.name });
	await tool.run("slide.select", { slide: 3 });
	await tool.run("show.from-current");
	expect(showOf(tool)).toMatchObject({ slide: 3, steps: 0 });
	expect(drawn(tool, box.name).opacity).toBe(0);
	await tool.run("show.click", { object: circle.name });
	await wait(tool, 0.5);
	expect(drawn(tool, box.name).opacity).toBe(1);
	expect(showOf(tool)).toMatchObject({ slide: 3, screen: "slide" });
});

test("slides.animation-extras.painter", async () => {
	const values = random("slides.animation-extras.painter");
	const { deck, box, circle } = madeDeck(values);
	const option = values.pick(["From Left", "From Right", "From Top"]);
	const seconds = steps(values, [0.75, 3], 0.25);
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, circle.name, SPIN);
	await effectOn(tool, 3, box.name, FLY_IN);
	await tool.run("animation.effect-option", { option });
	await tool.run("animation.duration", { seconds });
	await tool.run("animation.painter");
	await tool.run("object.select", { objects: [circle.name] });
	const painted = effectsOf(tool, 3).filter((each) => each.object === circle.name);
	expect(painted).toEqual([
		expect.objectContaining({ effect: "Fly In", duration: expect.closeTo(seconds, 6) }),
	]);
	expect(painted[0]?.options).toContain(option);
	expect(
		effectsOf(tool, 3)
			.filter((each) => each.object === box.name)
			.map((each) => each.effect),
	).toEqual(["Fly In"]);
	// The painter is off: selecting another object gives it nothing.
	await tool.run("object.select", { objects: ["Title 1"] });
	expect(effectsOf(tool, 3).filter((each) => each.object === "Title 1")).toEqual([]);
});
