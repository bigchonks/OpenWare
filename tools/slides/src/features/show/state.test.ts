// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";

let session: ReturnType<typeof createSession>;

/** Three slides of a new presentation, the first of them current. */
beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("slide.new");
	await session.run("slide.new");
	await session.run("slide.select", { slide: 1 });
});

const show = () => session.state().show;

/** Draws a rectangle on the slide at `position`, gives it an effect, and gives its name. */
async function animated(position: number, choice: Record<string, string>): Promise<string> {
	await session.run("slide.select", { slide: position });
	await session.run("shape.choose", { shape: "Rectangle" });
	await session.run("shape.draw", { x: 10, y: 10, toX: 110, toY: 60 });
	await session.run("animation.apply", choice);
	return session.state().selection.objects[0] ?? "";
}

function opacity(name: string): number | undefined {
	return show()?.objects.find((object) => object.name === name)?.opacity;
}

it("plays the slides that are not hidden, then the end screen, then ends", async () => {
	await session.run("slide.hide");
	await session.run("show.from-beginning");
	expect(show()).toMatchObject({ mode: "full", slide: 2, screen: "slide" });
	expect(show()?.status).toBe("Slide 2 of 3");
	await session.run("show.next");
	await session.run("show.next");
	expect(show()).toMatchObject({ slide: 3, screen: "end" });
	await session.run("show.previous");
	expect(show()).toMatchObject({ slide: 3, screen: "slide" });
	await session.run("show.next");
	await session.run("show.next");
	expect(show()).toBeNull();
	expect(session.state().current).toBe(3);
});

it("tells when every slide is hidden, but shows a hidden one that is current", async () => {
	await session.run("slide.select-all");
	await session.run("slide.hide");
	await expect(session.run("show.from-beginning")).rejects.toThrow("hidden");
	expect(show()).toBeNull();
	await session.run("show.from-current");
	expect(show()?.slide).toBe(1);
});

it("plays effects as time passes, and takes them back", async () => {
	const name = await animated(2, { class: "entrance", effect: "Fade" });
	await session.run("show.from-current");
	expect(show()).toMatchObject({ slide: 2, step: 0, steps: 1 });
	expect(opacity(name)).toBe(0);
	await session.run("show.next");
	await session.run("show.wait", { seconds: 0.25 });
	expect(opacity(name)).toBe(0.5);
	await session.run("show.next");
	expect(show()?.slide).toBe(3);
	await session.run("show.previous");
	expect(show()).toMatchObject({ slide: 2, step: 1 });
	expect(opacity(name)).toBe(1);
	await session.run("show.previous");
	expect(show()).toMatchObject({ slide: 2, step: 0 });
	expect(opacity(name)).toBe(0);
});

it("goes on by a click, and tells when the object clicked is not there", async () => {
	await session.run("show.from-beginning");
	await session.run("show.click");
	expect(show()?.slide).toBe(2);
	await expect(session.run("show.click", { object: "Nothing" })).rejects.toThrow("Nothing");
	await expect(session.run("show.hover", { object: "Nothing" })).rejects.toThrow("Nothing");
	expect(show()?.slide).toBe(2);
});

it("moves on from a black screen, and ends when another presentation opens", async () => {
	await session.run("show.from-beginning");
	await session.run("show.black-screen", { on: false });
	expect(show()?.screen).toBe("slide");
	await session.run("show.black-screen");
	await session.run("show.next");
	expect(show()).toMatchObject({ slide: 2, screen: "slide" });
	await session.open([await session.save()]);
	expect(show()).toBeNull();
});

it("answers bad arguments with a problem and leaves the show as it is", async () => {
	await session.run("show.from-beginning");
	const before = show();
	const calls: [string, Record<string, unknown>][] = [
		["show.go-to", {}],
		["show.go-to", { slide: 1e9 }],
		["show.black-screen", { on: 1 }],
		["show.next", { ink: "maybe" }],
		["show.end", { timings: 1e9 }],
		["show.wait", { seconds: -1 }],
		["show.wait", {}],
		["show.click", { object: 5 }],
	];
	for (const [command, args] of calls) {
		await expect(session.run(command, args), command).rejects.toThrow();
		expect(show(), command).toEqual(before);
	}
});

it("leaves the commands that change the presentation off until it ends", async () => {
	await session.run("show.from-beginning");
	expect(session.state().disabled).toEqual(
		expect.arrayContaining(["slide.new", "edit.undo", "file.new", "show.from-current"]),
	);
	await session.run("show.end");
	expect(session.state().disabled).not.toContain("slide.new");
	expect(session.state().disabled).toContain("show.next");
});

it("goes on by itself after a slide's time, and carries over what is left of a long wait", async () => {
	await session.run("transition.timing", { after: 1 });
	await session.run("slide.select", { slide: 2 });
	await session.run("transition.apply", { transition: "Push" });
	await session.run("transition.timing", { after: 2 });
	await session.run("show.from-beginning");
	await session.run("show.wait", { seconds: 2.5 });
	expect(show()).toMatchObject({ slide: 2, transition: null });
	await session.run("show.wait", { seconds: 1.4 });
	expect(show()?.slide).toBe(2);
	await session.run("show.wait", { seconds: 0.2 });
	expect(show()?.slide).toBe(3);
});

it("waits for the effects that play, and not while a black screen covers the slide", async () => {
	await animated(1, { class: "entrance", effect: "Fade" });
	await session.run("transition.timing", { after: 1 });
	await session.run("show.from-beginning");
	await session.run("show.wait", { seconds: 0.8 });
	await session.run("show.next");
	await session.run("show.wait", { seconds: 0.4 });
	expect(show()?.slide).toBe(1);
	await session.run("show.wait", { seconds: 0.2 });
	expect(show()?.slide).toBe(2);
	await session.run("show.previous");
	await session.run("show.black-screen");
	await session.run("show.wait", { seconds: 5 });
	expect(show()).toMatchObject({ slide: 1, screen: "black" });
	await session.run("show.black-screen");
	await session.run("show.wait", { seconds: 1.1 });
	expect(show()?.slide).toBe(2);
});

it("stays at the end screen, and gives the last slide its time again on the way back", async () => {
	await session.run("slide.select", { slide: 3 });
	await session.run("transition.timing", { after: 1 });
	await session.run("show.from-current");
	await session.run("show.wait", { seconds: 10 });
	expect(show()).toMatchObject({ slide: 3, screen: "end" });
	await session.run("show.previous");
	await session.run("show.wait", { seconds: 0.9 });
	expect(show()?.screen).toBe("slide");
	await session.run("show.wait", { seconds: 0.2 });
	expect(show()?.screen).toBe("end");
});
