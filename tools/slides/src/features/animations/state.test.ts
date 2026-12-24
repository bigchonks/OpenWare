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
	currentSlide()?.effects.map(({ kind, start, duration, fades }) => [kind, start, duration, fades]);

it("gives the first object an effect on a click and the others theirs with it", async () => {
	await session.run("animation.apply", { class: "entrance", effect: "Fade" });
	expect(effects()).toEqual([
		["entr", "click", 0.5, true],
		["entr", "with", 0.5, true],
	]);
	const file = await session.save();
	await session.open([file]);
	expect(effects()).toHaveLength(2);
});

it("replaces the effects an object has, and None removes them", async () => {
	await session.run("animation.apply", { class: "entrance", effect: "Fade" });
	await session.run("animation.apply", { class: "exit", effect: "Disappear" });
	expect(effects()).toEqual([
		["exit", "click", 0, false],
		["exit", "with", 0, false],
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
