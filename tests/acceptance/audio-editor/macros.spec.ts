import { expect, test } from "@openware/e2e";
import { decodeAudio, isSilent, lengthSeconds, peakDb, sameSamples } from "@openware/e2e/audio";
import type { Locator } from "@playwright/test";
import {
	button,
	choose,
	chooseFiles,
	dialog,
	expectNear,
	expectTracks,
	exportAudio,
	fixtureAudio,
	openEditor,
	openWith,
	savedAfter,
	TOLERANCE,
	type Tool,
	zip,
} from "./support.ts";

async function openMacroManager(tool: Tool): Promise<Locator> {
	await choose(tool, "Tools", "Macro Manager");
	const manager = dialog(tool, "Macro Manager");
	await expect(manager).toBeVisible();
	return manager;
}

function macro(manager: Locator, name: string): Locator {
	return manager
		.getByRole("listbox", { name: "Macros", exact: true })
		.getByRole("option", { name, exact: true });
}

/** Makes a macro with New, naming it in the dialog New opens, and chooses it. */
async function newMacro(tool: Tool, manager: Locator, name: string): Promise<void> {
	await button(manager, "New").click();
	const naming = tool.getByRole("dialog", { name: /^(?!Macro Manager$)/ });
	await naming.getByRole("textbox").fill(name);
	await button(naming, "OK").click();
	await expect(naming).toBeHidden();
	await macro(manager, name).click();
}

/** Inserts a step with Insert, choosing the command in the Select Command dialog. */
async function insertStep(tool: Tool, manager: Locator, command: string): Promise<void> {
	await button(manager, "Insert").click();
	const select = dialog(tool, "Select Command");
	await select.getByRole("option", { name: command, exact: true }).click();
	await button(select, "OK").click();
	await expect(select).toBeHidden();
}

test("audio.macros.fade-ends", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await choose(tool, "Tools", "Apply Macro", "Fade Ends");
	const audio = await exportAudio(page, tool);
	const end = lengthSeconds(audio);
	expect(peakDb(audio, { start: 0, end: 0.05 })).toBeLessThan(-25);
	expect(peakDb(audio, { start: end - 0.05, end })).toBeLessThan(-25);
	expect(isSilent(audio, { start: 2, end: 2.5 })).toBe(true);
});

test("audio.macros.new", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	const manager = await openMacroManager(tool);
	await newMacro(tool, manager, "Flip");
	await insertStep(tool, manager, "Invert");
	await button(manager, "Save").click();
	await manager.press("Escape");
	await expect(manager).toBeHidden();
	await choose(tool, "Tools", "Apply Macro", "Flip");
	const audio = await exportAudio(page, tool);
	const tone = await fixtureAudio("tone.wav");
	const negative = (tone.channels[0] as Float32Array).map((sample) => -sample);
	expect(sameSamples(audio.channels[0] as Float32Array, negative)).toBe(true);
});

test("audio.macros.files", async ({ page }) => {
	const tool = await openEditor(page);
	const manager = await openMacroManager(tool);
	await macro(manager, "MP3 Conversion").click();
	const saved = await savedAfter(page, () =>
		chooseFiles(page, button(manager, "Files"), ["tone.wav", "gap.wav"]),
	);
	const files = zip(saved);
	const names = files.map((entry) => entry.name.split("/").pop() ?? entry.name);
	expect(names.sort()).toEqual(["gap.mp3", "tone.mp3"]);
	for (const entry of files) {
		const audio = await decodeAudio(entry.bytes);
		expect(audio.format).toBe("mp3");
		expectNear(peakDb(audio), -1, TOLERANCE.aboutLevel, `${entry.name} peak`);
	}
	await expectTracks(tool, []);
});
