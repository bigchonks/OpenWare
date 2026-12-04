import { isSilent, lengthSeconds } from "@openware/e2e/audio";
import {
	type App,
	choose,
	chooseFiles,
	expect,
	expectNear,
	expectSpans,
	exportAudio,
	importEach,
	menuItem,
	openMenuPath,
	selectAll,
	TOLERANCE,
	test,
} from "./support.ts";

/** Imports tone.wav and labels.txt and selects every track. */
async function withLabels(app: App): Promise<void> {
	await importEach(app, "tone.wav");
	await choose(app, "File", "Import", "Labels");
	await chooseFiles(app, ["labels.txt"]);
	await expectSpans(app, "labels", ["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
	await selectAll(app);
}

/** Chooses an item of Edit > Labeled Audio; the last match is the submenu's, after the Edit menu's own. */
async function chooseLabeledAudio(app: App, item: string): Promise<void> {
	await openMenuPath(app, "Edit", "Labeled Audio", item);
	await menuItem(app, item).last().click();
}

test("audio.labeled-audio.delete", async ({ app }) => {
	await withLabels(app);
	await chooseLabeledAudio(app, "Delete");
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 0.7, TOLERANCE.length, "the length");
});

test("audio.labeled-audio.silence", async ({ app }) => {
	await withLabels(app);
	await chooseLabeledAudio(app, "Silence Audio");
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "the length");
	expect(isSilent(audio, { start: 0.5, end: 0.8 }), "0.5 to 0.8 s is silent").toBe(true);
});
