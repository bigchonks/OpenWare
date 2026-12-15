import { rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	type Editor,
	emptyEditor,
	expectNear,
	exported,
	makeTone,
	openFiles,
	problemAfter,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

/** A command's shortcuts, none when the state leaves it out. */
function keysOf(tool: Editor, command: string): readonly string[] {
	return tool.state().shortcuts[command] ?? [];
}

/** Runs the command the shortcut `keys` belongs to, as pressing them in the tool does. */
async function press(tool: Editor, keys: string): Promise<void> {
	const bound = Object.entries(tool.state().shortcuts).find(([, all]) => all.includes(keys));
	if (bound === undefined) throw new Error(`no command has the shortcut ${keys}`);
	await tool.run(bound[0]);
}

/** Gives Fade In the shortcut Ctrl+X, which Set asks about first, and confirms the move. */
async function moveCutKeyToFadeIn(tool: Editor): Promise<void> {
	const set = { command: "effect.fade-in", shortcut: "Ctrl+X" };
	const question = await problemAfter(tool, () => tool.run("shortcut.set", set));
	expect(question, "Set asks before moving the shortcut").not.toBe("");
	expect(keysOf(tool, "edit.cut"), "Cut's shortcut before the answer").toEqual(["Ctrl+X"]);
	await tool.run("shortcut.set", { ...set, inUse: "move" });
}

test("audio.shortcuts.set", async () => {
	const tone = makeTone(random("audio.shortcuts.set"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("shortcut.set", { command: "effect.fade-in", shortcut: "Ctrl+Alt+F" });
	expect(keysOf(tool, "effect.fade-in")).toEqual(["Ctrl+Alt+F"]);
	await press(tool, "Ctrl+Alt+F");
	const audio = await exported(tool);
	expect(audio.channels[0]?.[0], "the first sample").toBe(0);
	// Faded in: a linear fade's gain has a mean square of 0.1² / 3 over the first tenth and
	// (1 - 0.9³) / 0.3 over the last.
	const rms = db(tone.amplitude / Math.SQRT2);
	const first = rms + 10 * Math.log10(0.01 / 3);
	const last = rms + 10 * Math.log10((1 - 0.9 ** 3) / 0.3);
	expectNear(rmsDb(audio, "first 10 %"), first, TOLERANCE.aboutLevel, "first 10 % RMS");
	expectNear(rmsDb(audio, "last 10 %"), last, TOLERANCE.aboutLevel, "last 10 % RMS");
});

test("audio.shortcuts.conflict", async () => {
	const tool = await emptyEditor();
	await moveCutKeyToFadeIn(tool);
	expect(keysOf(tool, "effect.fade-in"), "Fade In").toEqual(["Ctrl+X"]);
	expect(keysOf(tool, "edit.cut"), "Cut").toEqual([]);
});

test("audio.shortcuts.defaults", async () => {
	const tool = await emptyEditor();
	await moveCutKeyToFadeIn(tool);
	await tool.run("shortcuts.defaults");
	expect(keysOf(tool, "edit.cut"), "Cut").toEqual(["Ctrl+X"]);
	expect(keysOf(tool, "effect.fade-in"), "Fade In").toEqual([]);
});
