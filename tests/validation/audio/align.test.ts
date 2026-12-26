import { lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	expectNear,
	exported,
	hundredths,
	makeGap,
	makeTone,
	openFiles,
	random,
	selectAll,
	selectedTracks,
	setCursor,
	spanName,
	TOLERANCE,
	trackNames,
	word,
} from "./support.ts";

test("audio.align.end-to-end", async () => {
	const tone = makeTone(random("audio.align.end-to-end"));
	const tool = await openFiles(tone.file, tone.file);
	await selectAll(tool);
	await tool.run("tracks.align-end-to-end");
	const end = 2 * tone.seconds;
	expect(clipSpans(tool, 1)).toEqual([spanName("tone", tone.seconds, end)]);
	expectNear(lengthSeconds(await exported(tool)), end, TOLERANCE.length, "the length");
});

test("audio.align.to-cursor", async () => {
	const values = random("audio.align.to-cursor");
	const [tone, gap] = [makeTone(values), makeGap(values)];
	const cursor = hundredths(values, 0.2, 0.8);
	const tool = await openFiles(tone.file, gap.file);
	await setCursor(tool, cursor, [0, 1]);
	expect(selectedTracks(tool)).toEqual([0, 1]);
	await tool.run("tracks.align-start-to-cursor");
	expect(clipSpans(tool, 0)).toEqual([spanName("tone", cursor, cursor + tone.seconds)]);
	expect(clipSpans(tool, 1)).toEqual([spanName("gap", cursor, cursor + gap.seconds)]);
});

test("audio.align.sort", async () => {
	const values = random("audio.align.sort");
	const names: string[] = [];
	while (names.length < 3) names.push(word(values, names));
	const files = names.map((name) => makeTone(values, { seconds: 0.5 }, `${name}.wav`).file);
	const tool = await openFiles(...files);
	await tool.run("tracks.sort-by-name");
	expect(trackNames(tool)).toEqual([...names].sort());
	// Two tracks can be sorted as well, here by when their audio starts.
	const pair = await openFiles(...files.slice(0, 2));
	await pair.run("clip.move", { track: 0, clip: 0, by: hundredths(values, 0.5, 1.5) });
	await pair.run("tracks.sort-by-start");
	expect(trackNames(pair), "the later track last").toEqual([names[1], names[0]]);
});
