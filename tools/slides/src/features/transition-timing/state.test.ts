// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { type SoundName, soundFile } from "../../model/sounds.ts";

let session: ReturnType<typeof createSession>;

const transition = (slide = 1) => session.state().slides[slide - 1]?.transition;
const timing = (args: Record<string, unknown>) => session.run("transition.timing", args);
const wav = (sound: SoundName = "Click") => soundFile(sound).slice();

/** Two slides with Fade, the first of them current and selected alone. */
beforeEach(async () => {
	session = createSession();
	await session.run("file.new");
	await session.run("slide.new");
	await session.run("slide.select-all");
	await session.run("transition.apply", { transition: "Fade" });
	await session.run("slide.select", { slide: 1 });
});

it("sets every selected slide in one step, and leaves what is left out", async () => {
	await timing({ after: 3, onMouseClick: false });
	await session.run("slide.select-all");
	await timing({ duration: 2, sound: "Chime" });
	expect(transition(1)).toMatchObject({ duration: 2, sound: "Chime", after: 3 });
	expect(transition(2)).toMatchObject({ duration: 2, sound: "Chime", after: null });
	expect(transition(1)?.onMouseClick).toBe(false);
	await session.run("edit.undo");
	expect(transition(1)).toMatchObject({ duration: 0.7, sound: "No Sound", after: 3 });
	expect(transition(2)).toMatchObject({ duration: 0.7, sound: "No Sound" });
	await timing({ after: false });
	expect(transition(1)?.after).toBeNull();
});

it("keeps a sound's loop as the sound changes, and ends it with the sound", async () => {
	await timing({ sound: "Wind", loop: true });
	await timing({ sound: "Laser" });
	expect(transition()).toMatchObject({ sound: "Laser", loop: true });
	await timing({ sound: "Stop Previous Sound" });
	expect(transition()).toMatchObject({ sound: "Stop Previous Sound", loop: false });
	await timing({ sound: "No Sound" });
	expect(transition()).toMatchObject({ sound: "No Sound", loop: false });
});

it("embeds a chosen WAV file under its name in place of a sound", async () => {
	await timing({ sound: "Bomb", files: [{ name: "ding.wav", bytes: wav() }] });
	const file = await session.save();
	await session.open([file]);
	expect(transition()).toMatchObject({ sound: "ding", loop: false });
});

it("stores a sound once however many slides start it", async () => {
	const before = (await session.save()).bytes.length;
	await timing({ sound: "Applause" });
	const once = (await session.save()).bytes.length;
	await session.run("slide.select-all");
	await timing({ sound: "Applause" });
	const twice = (await session.save()).bytes.length;
	expect(twice - once).toBeLessThan((once - before) / 10);
});

it("answers settings it cannot take with a problem, and changes nothing", async () => {
	const text = new TextEncoder().encode("RIFF but no sound");
	const cut = wav().slice(0, 40);
	const wrong = [
		{ duration: 0 },
		{ duration: 60 },
		{ duration: Number.NaN },
		{ duration: "2" },
		{ after: -1 },
		{ after: 1e9 },
		{ after: true },
		{ sound: "Moo" },
		{ loop: 1 },
		{ loop: true },
		{ onMouseClick: null },
		{ files: [] },
		{ files: [null] },
		{ files: [{ name: "notes.wav", bytes: text }] },
		{ files: [{ name: "cut.wav", bytes: cut }] },
		{ sound: "Chime", duration: 99 },
	];
	const before = transition();
	for (const args of wrong) await expect(timing(args)).rejects.toThrow();
	expect(transition()).toEqual(before);
});

it("has no duration to set where no selected slide has a transition", async () => {
	await session.run("transition.apply", { transition: "None" });
	await expect(timing({ duration: 2 })).rejects.toThrow("transition");
	await timing({ after: 1 });
	expect(transition()).toMatchObject({ name: "None", after: 1 });
});

it("shows the current slide's settings in its dialog, then what is typed", async () => {
	const settings = (typed: Record<string, unknown> = {}) =>
		session.run("dialog.settings", { command: "transition.timing", settings: typed });
	expect(await settings()).toEqual({
		duration: 0.7,
		sound: "No Sound",
		loop: false,
		onMouseClick: true,
		after: false,
	});
	expect(await settings({ sound: "Wind", loop: true, after: 2 })).toMatchObject({
		sound: "Wind",
		loop: true,
		after: 2,
	});
});
