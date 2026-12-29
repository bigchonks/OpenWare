// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { currentSlide } from "../../model/document.ts";

let session: ReturnType<typeof createSession>;

/** A new presentation with its title and subtitle selected. */
beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("select.all");
});

/** The effects of the current slide, in short. */
const effects = () =>
	currentSlide()?.effects.map(({ kind, start, duration }) => [kind, start, duration]);

it("gives the first object an effect on a click and the others theirs with it", async () => {
	await session.run("animation.apply", { class: "entrance", effect: "Fade" });
	expect(effects()).toEqual([
		["entr", "click", 0.5],
		["entr", "with", 0.5],
	]);
	const file = await session.save();
	await session.open([file]);
	expect(effects()).toHaveLength(2);
});

it("replaces the effects an object has, and None removes them", async () => {
	await session.run("animation.apply", { class: "entrance", effect: "Fade" });
	await session.run("animation.apply", { class: "exit", effect: "Disappear" });
	expect(effects()).toEqual([
		["exit", "click", 0],
		["exit", "with", 0],
	]);
	await session.run("animation.apply", { effect: "None" });
	expect(effects()).toEqual([]);
	await session.run("edit.undo");
	expect(effects()).toHaveLength(2);
});

it("answers an effect it does not have with a problem", async () => {
	const calls = [
		{},
		{ effect: "Fade" },
		{ class: "exit", effect: "Nope" },
		{ class: 1, effect: 2 },
	];
	for (const args of calls) {
		await expect(session.run("animation.apply", args)).rejects.toThrow();
		expect(effects()).toEqual([]);
	}
	await session.run("select.none");
	expect(session.state().disabled).toContain("animation.apply");
});

/** What the state tells of the effects of the current slide. */
const shown = () => session.state().slides[(session.state().current ?? 1) - 1]?.effects ?? [];

it("sets the options, the start and the times of the selected effects, which a file keeps", async () => {
	await session.run("object.select", { objects: ["Title 1"] });
	await session.run("animation.apply", { class: "emphasis", effect: "Spin" });
	await session.run("animation.effect-option", { option: "Counterclockwise" });
	await session.run("animation.effect-option", { option: "Half Spin" });
	await session.run("animation.start", { start: "After Previous" });
	await session.run("animation.duration", { seconds: 3 });
	await session.run("animation.delay", { seconds: 0.5 });
	const effect = {
		class: "emphasis",
		effect: "Spin",
		options: ["Counterclockwise", "Half Spin"],
		start: "After Previous",
		step: 0,
		duration: 3,
		delay: 0.5,
	};
	expect(shown()).toMatchObject([effect]);
	await session.open([await session.save()]);
	expect(shown()).toMatchObject([effect]);
});

it("answers bad settings with a problem and changes nothing", async () => {
	await session.run("animation.apply", { class: "entrance", effect: "Appear" });
	const before = currentSlide()?.effects;
	const calls: [string, Record<string, unknown>][] = [
		["animation.start", { start: "Later" }],
		["animation.duration", { seconds: 2 }],
		["animation.duration", { seconds: 60 }],
		["animation.delay", { seconds: -1 }],
		["animation.delay", { seconds: Number.NaN }],
		["animation.apply", { class: "path", effect: "Lines" }],
		["animation.apply", { class: "emphasis", effect: "Bold Reveal" }],
	];
	// Appear has no options, and neither has the text of objects without any.
	expect(session.state().disabled).toContain("animation.effect-option");
	for (const [command, args] of calls) {
		await expect(session.run(command, args)).rejects.toThrow();
	}
	expect(currentSlide()?.effects).toBe(before);
});

it("plays the text of an object in the sequence that is chosen", async () => {
	await session.run("text.edit", { object: "Title 1" });
	await session.run("text.type", { text: "One\nTwo" });
	await session.run("object.select", { objects: ["Title 1"] });
	await session.run("animation.apply", { class: "entrance", effect: "Fade" });
	expect(shown()).toMatchObject([{ options: ["As One Object"], step: 1 }]);
	await session.run("animation.effect-option", { option: "By Paragraph" });
	expect(shown()).toMatchObject([{ options: ["By Paragraph"] }]);
	expect(effects()).toEqual([
		["entr", "click", 0.5],
		["entr", "click", 0.5],
	]);
	await session.run("animation.effect-option", { option: "As One Object" });
	expect(effects()).toHaveLength(1);
});

it("previews the effects of the slide one after another and changes nothing", async () => {
	expect(session.state().disabled).toContain("animation.preview");
	await session.run("animation.apply", { class: "entrance", effect: "Fade" });
	const before = currentSlide();
	await session.run("animation.preview");
	expect(session.state().preview?.kind).toBe("effects");
	await session.run("show.wait", { seconds: 0.25 });
	expect(session.state().preview?.objects.map(({ opacity }) => opacity)).toEqual([0.5, 0.5]);
	await session.run("show.wait", { seconds: 0.25 });
	expect(session.state().preview).toBeNull();
	expect(currentSlide()).toBe(before);
});
