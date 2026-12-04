import { type Audio, decodeAudio, lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	choose,
	chooseFiles,
	expect,
	expectNear,
	expectSpans,
	exportFiles,
	importEach,
	type SavedFile,
	TOLERANCE,
	test,
} from "./support.ts";

/** The files the export saved in its folder, decoded, by file name. */
async function decoded(saved: SavedFile[]): Promise<Map<string, Audio>> {
	const files = new Map<string, Audio>();
	for (const file of saved) files.set(file.name, await decodeAudio(file.bytes));
	return files;
}

function file(files: Map<string, Audio>, name: string): Audio {
	const audio = files.get(name);
	if (audio === undefined) throw new Error(`the folder received no ${name}`);
	return audio;
}

test("audio.multiple-export.labels", async ({ app }) => {
	await importEach(app, "tone.wav");
	await choose(app, "File", "Import", "Labels");
	await chooseFiles(app, ["labels.txt"]);
	await expectSpans(app, "labels", ["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
	const files = await decoded(
		await exportFiles(app, {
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

test("audio.multiple-export.tracks", async ({ app }) => {
	await importEach(app, "tone.wav", "gap.wav");
	const files = await decoded(
		await exportFiles(app, { range: "Multiple files", settings: { Tracks: true } }),
	);
	expect([...files.keys()].sort()).toEqual(["gap.wav", "tone.wav"]);
	expectNear(lengthSeconds(file(files, "tone.wav")), 1, TOLERANCE.length, "tone.wav length");
	expectNear(lengthSeconds(file(files, "gap.wav")), 3, TOLERANCE.length, "gap.wav length");
});
