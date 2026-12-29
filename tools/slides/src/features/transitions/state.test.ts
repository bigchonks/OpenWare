// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let session: ReturnType<typeof createSession>;

const transition = (slide = 1) => session.state().slides[slide - 1]?.transition;

/** A new presentation with two slides, the second one current. */
beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("slide.new");
});

it("takes one option of either group at a time, and keeps them in the file", async () => {
	await session.run("transition.apply", { transition: "Shape" });
	expect(transition(2)).toMatchObject({ options: ["Circle", "Out"], duration: 2 });
	await session.run("transition.effect-option", { option: "In" });
	await session.run("transition.effect-option", { option: "Diamond" });
	const file = await session.save();
	await session.open([file]);
	expect(transition(2)).toMatchObject({ name: "Shape", options: ["Diamond", "In"] });
});

it("makes each change one step that Undo takes back, and none where nothing changes", async () => {
	await session.run("transition.apply", { transition: "Cube" });
	await session.run("transition.apply", { transition: "Cube" });
	await session.run("edit.undo");
	expect(transition(2)?.name).toBe("None");
	await session.run("transition.apply", { transition: "None" });
	expect(session.state().disabled).not.toContain("edit.redo");
});

it("answers a transition or option it does not have with a problem", async () => {
	await session.run("transition.apply", { transition: "Fade" });
	for (const wrong of [{}, { transition: 1 }, { transition: "Newsflash" }]) {
		await expect(session.run("transition.apply", wrong)).rejects.toThrow();
	}
	for (const wrong of [{}, { option: null }, { option: "From Left" }]) {
		await expect(session.run("transition.effect-option", wrong)).rejects.toThrow();
	}
	expect(transition(2)).toMatchObject({ name: "Fade", options: ["Smoothly"] });
});

it("plays a preview only where the slide editor shows, until something changes", async () => {
	await session.run("transition.apply", { transition: "Push" });
	expect(session.state().preview).toMatchObject({ kind: "transition", transition: 0 });
	await session.run("show.wait", { seconds: 0.5 });
	expect(session.state().preview?.transition).toBeCloseTo(0.5);
	await session.run("slide.select", { slide: 1 });
	expect(session.state().preview).toBeNull();
	expect(session.state().disabled).toContain("transition.preview");
	await session.run("view.slide-sorter");
	await session.run("transition.apply", { transition: "Push" });
	expect(session.state().preview).toBeNull();
});

it("starts the animation of a slide once the transition into it is over", async () => {
	await session.run("transition.apply", { transition: "Push" });
	await session.run("show.from-current");
	expect(session.state().show?.transition).toBe(0);
	await session.run("show.wait", { seconds: 1 });
	expect(session.state().show?.transition).toBeNull();
	await session.run("show.previous");
	await session.run("show.next");
	expect(session.state().show?.transition).toBe(0);
});
