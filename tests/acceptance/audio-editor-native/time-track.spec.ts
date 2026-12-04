import { lengthSeconds, sameSamples, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	type App,
	choose,
	expect,
	expectNear,
	expectTracks,
	exportAudio,
	fixtureAudio,
	importEach,
	input,
	pointAt,
	settle,
	TOLERANCE,
	test,
	track,
	trackButton,
} from "./support.ts";

/** Where the speed line sits at 100 %, as a share of the height from the top of a 50 % to 200 % scale. */
const LINE_AT_100 = (200 - 100) / (200 - 50);

async function importWithTimeTrack(app: App): Promise<void> {
	await importEach(app, "tone.wav");
	await choose(app, "Tracks", "Add New", "Time Track");
	await track(app, "Time Track").waitFor("visible");
}

/** Drags the time track's line at 0.5 s from 100 % up to the top of the track, 200 %. */
async function speedUpToTop(app: App): Promise<void> {
	const content = track(app, "Time Track");
	const start = await pointAt(app, content, 0.5, LINE_AT_100);
	const end = await pointAt(app, content, 0.5, 0);
	await input.drag(start, end);
	await settle();
}

test("audio.time-track.faster", async ({ app }) => {
	await importWithTimeTrack(app);
	await speedUpToTop(app);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 0.5, 0.5 * TOLERANCE.aboutLength, "length");
	expectNear(zeroCrossingFrequency(audio), 880, 880 * TOLERANCE.aboutFrequency, "frequency");
});

test("audio.time-track.removed", async ({ app }) => {
	await importWithTimeTrack(app);
	await speedUpToTop(app);
	await trackButton(app, "Time Track", "Delete track").click();
	await expectTracks(app, ["tone"]);
	const audio = await exportAudio(app);
	const tone = await fixtureAudio("tone.wav");
	expect(audio.channels).toHaveLength(tone.channels.length);
	expect(sameSamples(audio.channels[0] as Float32Array, tone.channels[0] as Float32Array)).toBe(
		true,
	);
});
