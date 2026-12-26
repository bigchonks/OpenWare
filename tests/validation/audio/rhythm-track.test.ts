import { lengthSeconds, onsets, strongestFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { emptyEditor, expectNear, exported, random, TOLERANCE } from "./support.ts";

test("audio.rhythm-track.bars", async () => {
	const values = random("audio.rhythm-track.bars");
	const [numberOfBars, tempo] = [values.int(1, 3), values.pick([100, 120, 150])];
	const tool = await emptyEditor();
	await tool.run("generate.rhythm-track", { numberOfBars, tempo });
	const audio = await exported(tool);
	// Four beats to the bar.
	const [beats, beat] = [4 * numberOfBars, 60 / tempo];
	expectNear(lengthSeconds(audio), beats * beat, TOLERANCE.length, "length");
	const times = onsets(audio);
	expect(times).toHaveLength(beats);
	times.forEach((time, index) => {
		expectNear(time, index * beat, TOLERANCE.length, `onset ${index + 1}`);
	});

	// Swing makes the beats uneven.
	const swinging = await emptyEditor();
	await swinging.run("generate.rhythm-track", { numberOfBars: 1, tempo, swingAmount: 0.5 });
	const swung = onsets(await exported(swinging));
	expect(swung, "beats with swing").toHaveLength(4);
	const steps = swung.slice(1).map((time, index) => time - (swung[index] ?? 0));
	expect(Math.max(...steps) - Math.min(...steps), "unevenness").toBeGreaterThan(0.01);

	// A weak beat an octave above the strong one, whatever overtones the ping has.
	const pinging = await emptyEditor();
	const strong = values.int(57, 69);
	await pinging.run("generate.rhythm-track", {
		numberOfBars: 1,
		beatsPerBar: 2,
		tempo: 60,
		beatSound: "ping-long",
		midiPitchOfStrongBeat: strong,
		midiPitchOfWeakBeat: strong + 12,
	});
	const pings = await exported(pinging);
	const pitch = (start: number) => strongestFrequency(pings, { start, end: start + 0.3 });
	expectNear(pitch(1) / pitch(0), 2, 0.06, "the weak beat's frequency over the strong one's");
});
