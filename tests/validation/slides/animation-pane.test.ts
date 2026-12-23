import { expect, test } from "vitest";
import {
	descendants,
	expectNear,
	openFile,
	random,
	savePptx,
	selectObjects,
	TOLERANCE,
	word,
	writePptx,
} from "./support.ts";
import {
	drawn,
	drawnIn,
	effectOn,
	effectsOf,
	expectDialog,
	FADE,
	FLY_IN,
	madeDeck,
	paneNames,
	previewOf,
	showOf,
	wait,
} from "./support-show.ts";

const CONTENT = "Content Placeholder 2";

test("slides.animation-pane.list", async () => {
	const { deck, box, circle } = madeDeck(random("slides.animation-pane.list"));
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FADE);
	await effectOn(tool, 3, circle.name, FLY_IN);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("animation.pane", { on: true });
	expect(paneNames(effectsOf(tool, 3))).toEqual([`${box.name}: Fade`, `${circle.name}: Fly In`]);
	expect(effectsOf(tool, 3).map((each) => each.step)).toEqual([1, 2]);
	await tool.run("animation.select", { effects: [2] });
	await tool.run("animation.move-earlier");
	expect(paneNames(effectsOf(tool, 3))).toEqual([`${circle.name}: Fly In`, `${box.name}: Fade`]);
	expect(tool.state().disabled).toContain("animation.move-earlier");
	await tool.run("animation.select", { effects: [2] });
	await tool.run("animation.remove");
	expect(paneNames(effectsOf(tool, 3))).toEqual([`${circle.name}: Fly In`]);
});

test("slides.animation-pane.after-animation", async () => {
	const values = random("slides.animation-pane.after-animation");
	const { deck, box } = madeDeck(values);
	const repeat = values.pick(["2", "3", "4", "5"]);
	const runs = Number(repeat);
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FADE);
	await tool.run("animation.effect-settings", { afterAnimation: "Hide After Animation", repeat });
	expect(effectsOf(tool, 3)[0]).toMatchObject({ repeat, afterAnimation: "Hide After Animation" });
	await tool.run("slide.select", { slide: 3 });
	await tool.run("show.from-current");
	await tool.run("show.next");
	// Half way through the last run of Fade's 0.5 s, then a quarter second after it ends.
	await wait(tool, (runs - 1) * 0.5 + 0.25);
	expectNear(drawn(tool, box.name).opacity, 0.5, TOLERANCE.share, "Box in its last run");
	await wait(tool, 0.5);
	expect(drawn(tool, box.name).opacity).toBe(0);
});

test("slides.animation-pane.paragraphs", async () => {
	const values = random("slides.animation-pane.paragraphs");
	const { deck } = madeDeck(values);
	const points = [...deck.points];
	const count = values.int(3, 5);
	while (points.length < count) points.push(word(values, [...points, ...deck.titles]));
	const slides = deck.spec.slides.map((slide, index) =>
		index === 1 ? { ...slide, text: [[deck.titles[1] ?? ""], points] } : slide,
	);
	const tool = await openFile({ name: deck.file.name, bytes: writePptx({ slides }) });
	await effectOn(tool, 2, CONTENT, FLY_IN);
	await tool.run("show.from-current");
	await tool.run("show.next");
	await tool.run("show.next");
	expect(showOf(tool)).toMatchObject({ slide: 2, step: 2, steps: count });
	expect(drawn(tool, CONTENT).paragraphs.slice(2)).toEqual(points.slice(2).map(() => 0));
	await tool.run("show.end");
	await selectObjects(tool, 2, CONTENT);
	await tool.run("animation.effect-settings", { groupText: "As One Object" });
	await tool.run("show.from-current");
	expect(showOf(tool)).toMatchObject({ slide: 2, step: 0, steps: 1 });
	await tool.run("show.next");
	await wait(tool, 0.5);
	expect(showOf(tool)).toMatchObject({ slide: 2, step: 1, steps: 1 });
	expect(drawn(tool, CONTENT).paragraphs).toEqual(points.map(() => 1));
});

test("slides.animation-pane.text", async () => {
	const values = random("slides.animation-pane.text");
	const { deck, box } = madeDeck(values);
	const [animateText, type] = values.pick([
		["By letter", "lt"],
		["By word", "wd"],
	] as const);
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FADE);
	await tool.run("animation.effect-settings", { animateText });
	expect(effectsOf(tool, 3)[0]).toMatchObject({ effect: "Fade", animateText });
	const saved = (await savePptx(tool)).slides[2]?.animations ?? [];
	expect(saved.map(({ shape, presetId }) => ({ shape, presetId }))).toEqual([
		{ shape: box.name, presetId: 10 },
	]);
	expect(descendants(saved[0]?.xml, "p:iterate")[0]?.attributes.type).toBe(type);
});

test("slides.animation-pane.play", async () => {
	const { deck, box, circle } = madeDeck(random("slides.animation-pane.play"));
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FADE);
	await effectOn(tool, 3, circle.name, FLY_IN);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("animation.pane", { on: true });
	const before = tool.state().slides;
	await tool.run("animation.play");
	expect(previewOf(tool).kind).toBe("effects");
	await wait(tool, 0.25);
	const early = previewOf(tool).objects;
	expectNear(drawnIn(early, box.name).opacity, 0.5, TOLERANCE.share, "Box half way through Fade");
	expect(drawnIn(early, circle.name).opacity, "Circle before its Fly In").toBe(0);
	// Box's Fade is over at 0.5 s and Circle's Fly In, from the bottom, half way at 0.75 s.
	await wait(tool, 0.5);
	const later = previewOf(tool).objects;
	expect(drawnIn(later, box.name).opacity).toBe(1);
	expect(drawnIn(later, circle.name).opacity, "Circle flying in").toBeGreaterThan(0);
	expect(drawnIn(later, circle.name).top, "Circle on its way up").toBeGreaterThan(
		circle.top + TOLERANCE.about,
	);
	await wait(tool, 0.25);
	expect(tool.state().preview).toBeNull();
	expect(tool.state().slides).toEqual(before);
});

test("slides.animation-pane.settings", async () => {
	const values = random("slides.animation-pane.settings");
	const { deck, box } = madeDeck(values);
	const tool = await openFile(deck.file);
	await effectOn(tool, 3, box.name, FADE);
	await expectDialog(
		tool,
		"animation.effect-settings",
		{
			sound: "No Sound",
			afterAnimation: "Don't Dim",
			animateText: "All at once",
			repeat: "none",
			rewind: false,
			animateAttachedShape: true,
			inReverseOrder: false,
			groupText: "As One Object",
		},
		[
			{ sound: values.pick(["Stop Previous Sound", "Applause", "Arrow", "Chime", "Whoosh"]) },
			{ afterAnimation: values.pick(["Hide After Animation", "Hide on Next Mouse Click"]) },
			{ animateText: values.pick(["By word", "By letter"]) },
			{ repeat: values.pick(["2", "3", "4", "5", "10", "Until Next Click", "Until End of Slide"]) },
			{ rewind: true },
			// The paragraph options apply once the text plays by paragraph.
			{ groupText: "By 1st Level Paragraphs", animateAttachedShape: false },
			{ groupText: "By 1st Level Paragraphs", inReverseOrder: true },
		],
	);
});
