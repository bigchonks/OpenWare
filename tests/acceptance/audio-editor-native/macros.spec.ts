import { readdir } from "node:fs/promises";
import { decodeAudio, isSilent, lengthSeconds, peakDb, sameSamples } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	chooseFiles,
	dialog,
	expect,
	expectNear,
	expectTracks,
	exportAudio,
	fixtureAudio,
	importEach,
	newFile,
	outputFolder,
	setControl,
	TOLERANCE,
	test,
} from "./support.ts";

async function openMacroManager(app: App): Promise<NativeLocator> {
	await choose(app, "Tools", "Macro Manager");
	const manager = dialog(app, "Macro Manager");
	await manager.waitFor("visible");
	return manager;
}

function macro(manager: NativeLocator, name: string): NativeLocator {
	return manager.getByRole("listbox", { name: "Macros" }).getByRole("option", { name });
}

/** Makes a macro with New, naming it in the New Macro dialog, and chooses it. */
async function newMacro(app: App, manager: NativeLocator, name: string): Promise<void> {
	await button(manager, "New").click();
	const naming = dialog(app, "New Macro");
	await naming.getByRole("textbox", { name: "Macro name" }).fill(name, "");
	await button(naming, "OK").click();
	await naming.waitFor("hidden");
	await macro(manager, name).click();
}

/** Inserts a step with Insert, choosing the command in the Select Command dialog. */
async function insertStep(app: App, manager: NativeLocator, command: string): Promise<void> {
	await button(manager, "Insert").click();
	const select = dialog(app, "Select Command");
	await select
		.getByRole("listbox", { name: "Commands" })
		.getByRole("option", { name: command })
		.click();
	await button(select, "OK").click();
	await select.waitFor("hidden");
}

/** Sets the macro output folder on the Directories page of Preferences to a new folder and returns it. */
async function setMacroOutput(app: App): Promise<string> {
	const folder = await outputFolder("macro-output");
	await choose(app, "Edit", "Preferences");
	const window = dialog(app, "Preferences");
	await window
		.getByRole("tablist", { name: "Pages" })
		.getByRole("tab", { name: "Directories" })
		.click();
	const panel = window.getByRole("tabpanel", { name: "Directories" });
	await panel.waitFor("visible");
	await setControl(panel, "Macro output", folder);
	await button(window, "OK").click();
	await window.waitFor("hidden");
	return folder;
}

/** Waits until `folder` holds exactly `names`, each written in full, and returns their bytes. */
async function received(folder: string, names: string[]): Promise<Map<string, Uint8Array>> {
	await expect
		.poll(async () => (await readdir(folder)).sort(), { timeout: 60_000 })
		.toEqual([...names].sort());
	const files = new Map<string, Uint8Array>();
	for (const name of names) {
		const others = new Set(names.filter((other) => other !== name));
		files.set(name, (await newFile(folder, others)).bytes);
	}
	return files;
}

test("audio.macros.fade-ends", async ({ app }) => {
	await importEach(app, "gap.wav");
	await choose(app, "Tools", "Apply Macro", "Fade Ends");
	const audio = await exportAudio(app);
	const end = lengthSeconds(audio);
	expect(peakDb(audio, { start: 0, end: 0.05 })).toBeLessThan(-25);
	expect(peakDb(audio, { start: end - 0.05, end })).toBeLessThan(-25);
	expect(isSilent(audio, { start: 2, end: 2.5 })).toBe(true);
});

test("audio.macros.new", async ({ app }) => {
	await importEach(app, "tone.wav");
	const manager = await openMacroManager(app);
	await newMacro(app, manager, "Flip");
	await insertStep(app, manager, "Invert");
	await button(manager, "Save").click();
	await button(manager, "Close").click();
	await manager.waitFor("hidden");
	await choose(app, "Tools", "Apply Macro", "Flip");
	const audio = await exportAudio(app);
	const tone = await fixtureAudio("tone.wav");
	const negative = (tone.channels[0] as Float32Array).map((sample) => -sample);
	expect(sameSamples(audio.channels[0] as Float32Array, negative)).toBe(true);
});

test("audio.macros.files", async ({ app }) => {
	const folder = await setMacroOutput(app);
	const manager = await openMacroManager(app);
	await macro(manager, "MP3 Conversion").click();
	await button(manager, "Files").click();
	await chooseFiles(app, ["tone.wav", "gap.wav"]);
	const files = await received(folder, ["tone.mp3", "gap.mp3"]);
	for (const [name, bytes] of files) {
		const audio = await decodeAudio(bytes);
		expect(audio.format).toBe("mp3");
		expectNear(peakDb(audio), -1, TOLERANCE.aboutLevel, `${name} peak`);
	}
	await expectTracks(app, []);
});
