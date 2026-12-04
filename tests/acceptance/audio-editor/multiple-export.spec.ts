import { expect, test } from "@openware/e2e";
import { type Audio, decodeAudio, lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	chooseFilesFromMenu,
	expectNear,
	expectSpans,
	exportFile,
	openWith,
	type SavedFile,
	TOLERANCE,
	zip,
} from "./support.ts";

/** The audio files in a saved ZIP, decoded, by file name without any folder. */
async function filesIn(saved: SavedFile): Promise<Map<string, Audio>> {
	const files = new Map<string, Audio>();
	for (const entry of zip(saved)) {
		files.set(entry.name.split("/").pop() ?? entry.name, await decodeAudio(entry.bytes));
	}
	return files;
}

function file(files: Map<string, Audio>, name: string): Audio {
	const audio = files.get(name);
	if (audio === undefined) throw new Error(`the ZIP holds no ${name}`);
	return audio;
}

test("audio.multiple-export.labels", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await chooseFilesFromMenu(page, tool, ["labels.txt"], ["File", "Import", "Labels"]);
	await expectSpans(tool, "labels", ["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
	const files = await filesIn(
		await exportFile(page, tool, {
			range: "Multiple files",
			settings: { Labels: true, "Using label/track name": true },
		}),
	);
	expect([...files.keys()].sort()).toEqual(["Intro.wav", "Verse.wav"]);
	for (const name of ["Intro.wav", "Verse.wav"]) {
		const audio = file(files, name);
		expectNear(lengthSeconds(audio), 0.3, TOLERANCE.length, `${name} length`);
		expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, `${name} frequency`);
	}
});

test("audio.multiple-export.tracks", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "gap.wav");
	const files = await filesIn(
		await exportFile(page, tool, { range: "Multiple files", settings: { Tracks: true } }),
	);
	expect([...files.keys()].sort()).toEqual(["gap.wav", "tone.wav"]);
	expectNear(lengthSeconds(file(files, "tone.wav")), 1, TOLERANCE.length, "tone.wav length");
	expectNear(lengthSeconds(file(files, "gap.wav")), 3, TOLERANCE.length, "gap.wav length");
});
