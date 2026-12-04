import { lengthSeconds } from "@openware/e2e/audio";
import {
	choose,
	expect,
	expectNear,
	expectSelection,
	expectSpans,
	expectTracks,
	exportAudio,
	importEach,
	selectAll,
	setCursor,
	TOLERANCE,
	test,
	trackButton,
} from "./support.ts";

test("audio.align.end-to-end", async ({ app }) => {
	await importEach(app, "tone.wav", "tone.wav");
	await selectAll(app);
	await choose(app, "Tracks", "Align Tracks", "Align End to End");
	await expectSpans(app, "tone", ["tone, 1.000 to 2.000 s"], 1);
	expectNear(lengthSeconds(await exportAudio(app)), 2, TOLERANCE.length, "the length");
});

test("audio.align.to-cursor", async ({ app }) => {
	await importEach(app, "tone.wav", "gap.wav");
	await setCursor(app, { track: "tone", at: 0.5 });
	await trackButton(app, "gap", "gap").click({ modifiers: ["ControlOrMeta"] });
	for (const name of ["tone", "gap"]) {
		await expect.poll(() => trackButton(app, name, name).isPressed()).toBe(true);
	}
	await expectSelection(app, 0.5, 0.5);
	await choose(app, "Tracks", "Align Tracks", "Start to Cursor/Selection Start");
	await expectSpans(app, "tone", ["tone, 0.500 to 1.500 s"]);
	await expectSpans(app, "gap", ["gap, 0.500 to 3.500 s"]);
});

test("audio.align.sort", async ({ app }) => {
	await importEach(app, "tone.wav", "stereo.wav", "gap.wav");
	await choose(app, "Tracks", "Sort Tracks", "By Name");
	await expectTracks(app, ["gap", "stereo", "tone"]);
});
