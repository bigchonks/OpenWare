import { expect, test } from "vitest";
import {
	expectNear,
	openFile,
	problemAfter,
	random,
	savePptx,
	selectObjects,
	TOLERANCE,
} from "./support.ts";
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

/** Fly In's directions besides its default From Bottom (presetSubtype 4), with their presetSubtype. */
const FLY_FROM = { "From Left": 8, "From Right": 2, "From Top": 1 } as const;

test("slides.animations.fade", async () => {
	const { deck, box } = madeDeck(random("slides.animations.fade"));
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FADE);
	expect(effectsOf(tool, 3)).toEqual([
		expect.objectContaining({
			object: box.name,
			class: "entrance",
			effect: "Fade",
			start: "On Click",
			duration: expect.closeTo(0.5, 3),
			delay: 0,
		}),
	]);
	const saved = (await savePptx(tool)).slides[2]?.animations ?? [];
	expect(saved).toHaveLength(1);
	expect(saved[0]).toMatchObject({
		shape: box.name,
		presetClass: "entr",
		presetId: 10,
		nodeType: "clickEffect",
	});
	expect(saved[0]?.duration).toBeCloseTo(0.5, 3);
});

test("slides.animations.options", async () => {
	const values = random("slides.animations.options");
	const { deck, box } = madeDeck(values);
	const option = values.pick(Object.keys(FLY_FROM) as (keyof typeof FLY_FROM)[]);
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FLY_IN);
	const first = (await savePptx(tool)).slides[2]?.animations ?? [];
	expect(first).toHaveLength(1);
	expect(first[0]).toMatchObject({ shape: box.name, presetId: 2, presetSubtype: 4 });
	expect(first[0]?.duration).toBeCloseTo(0.5, 3);
	await tool.run("animation.effect-option", { option });
	const second = (await savePptx(tool)).slides[2]?.animations ?? [];
	expect(second).toHaveLength(1);
	expect(second[0]).toMatchObject({ presetId: 2, presetSubtype: FLY_FROM[option] });
	expect(second[0]?.duration).toBeCloseTo(0.5, 3);
});

test("slides.animations.replace", async () => {
	const { deck, box } = madeDeck(random("slides.animations.replace"));
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FADE);
	await tool.run("animation.apply", { ...SPIN });
	expect(effectsOf(tool, 3)).toEqual([
		expect.objectContaining({
			object: box.name,
			class: "emphasis",
			effect: "Spin",
			duration: expect.closeTo(2, 3),
		}),
	]);
	const saved = (await savePptx(tool)).slides[2]?.animations ?? [];
	expect(saved.map(({ presetClass, presetId }) => ({ presetClass, presetId }))).toEqual([
		{ presetClass: "emph", presetId: 8 },
	]);
	await tool.run("animation.apply", { effect: "None" });
	expect(effectsOf(tool, 3)).toEqual([]);
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["animation.start", "animation.effect-option", "animation.preview"]),
	);
});

test("slides.animations.several", async () => {
	const { deck, box, circle } = madeDeck(random("slides.animations.several"));
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("object.select", { objects: [circle.name], mode: "toggle" });
	await tool.run("animation.apply", { class: "exit", effect: "Disappear" });
	const effects = effectsOf(tool, 3);
	expect(effects.map(({ object, start, step }) => ({ object, start, step }))).toEqual([
		{ object: box.name, start: "On Click", step: 1 },
		{ object: circle.name, start: "With Previous", step: 1 },
	]);
	expect(effects.map((each) => [each.class, each.effect])).toEqual([
		["exit", "Disappear"],
		["exit", "Disappear"],
	]);
	const saved = (await savePptx(tool)).slides[2]?.animations ?? [];
	expect(
		saved.map(({ shape, presetClass, presetId, nodeType }) => ({
			shape,
			presetClass,
			presetId,
			nodeType,
		})),
	).toEqual([
		{ shape: box.name, presetClass: "exit", presetId: 1, nodeType: "clickEffect" },
		{ shape: circle.name, presetClass: "exit", presetId: 1, nodeType: "withEffect" },
	]);
});

test("slides.animations.timing", async () => {
	const values = random("slides.animations.timing");
	const { deck, box } = madeDeck(values);
	const duration = steps(values, [0.75, 4], 0.25);
	const delay = steps(values, [0.25, 3], 0.25);
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FADE);
	await tool.run("animation.start", { start: "After Previous" });
	await tool.run("animation.duration", { seconds: duration });
	await tool.run("animation.delay", { seconds: delay });
	expect(effectsOf(tool, 3)).toEqual([
		expect.objectContaining({
			object: box.name,
			start: "After Previous",
			duration: expect.closeTo(duration, 6),
			delay: expect.closeTo(delay, 6),
		}),
	]);
	const saved = (await savePptx(tool)).slides[2]?.animations ?? [];
	expect(saved).toHaveLength(1);
	expect(saved[0]?.nodeType).toBe("afterEffect");
	expect(saved[0]?.duration).toBeCloseTo(duration, 3);
	expect(saved[0]?.delay).toBeCloseTo(delay, 3);
	const problem = await problemAfter(tool, () => tool.run("animation.duration", { seconds: 0 }));
	expect(problem).not.toBe("");
});

test("slides.animations.in-show", async () => {
	const values = random("slides.animations.in-show");
	const { deck, box } = madeDeck(values);
	// How far into Fade's 0.5 s the first look comes, in eighths of a second.
	const first = steps(values, [0.125, 0.375], 0.125);
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FADE);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("show.from-current");
	expect(showOf(tool)).toMatchObject({ slide: 3, step: 0, steps: 1 });
	expect(drawn(tool, box.name).opacity).toBe(0);
	await tool.run("show.next");
	expect(showOf(tool)).toMatchObject({ slide: 3, step: 1 });
	await wait(tool, first);
	expectNear(drawn(tool, box.name).opacity, first / 0.5, TOLERANCE.share, "Box's opacity");
	await wait(tool, 0.5 - first);
	expect(drawn(tool, box.name).opacity).toBe(1);
	await tool.run("show.previous");
	expect(showOf(tool)).toMatchObject({ slide: 3, step: 0 });
	expect(drawn(tool, box.name).opacity).toBe(0);
});
