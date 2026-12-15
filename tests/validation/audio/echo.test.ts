import { isSilent, lengthSeconds, peakDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	expectNear,
	exported,
	hundredths,
	makeGap,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.echo.decay", async () => {
	const values = random("audio.echo.decay");
	const gap = makeGap(values);
	// The first tone's echo falls in the silence, ending at least 0.2 s before the second tone.
	const delayTime = hundredths(values, gap.ends + 0.2, gap.resumes - gap.ends - 0.2);
	const decayFactor = values.int(30, 70) / 100;
	const tool = await openFiles(gap.file);
	await selectAll(tool);
	await tool.run("effect.echo", { delayTime, decayFactor });
	const audio = await exported(tool);
	const echo = { start: delayTime, end: delayTime + gap.ends };
	expectNear(lengthSeconds(audio), gap.seconds, TOLERANCE.length, "length");
	const silent = { start: gap.ends, end: delayTime };
	expect(isSilent(audio, silent), "the silence before the echo").toBe(true);
	const { frequency } = gap;
	expectNear(
		zeroCrossingFrequency(audio, echo),
		frequency,
		frequency * TOLERANCE.frequency,
		"echo frequency",
	);
	expectNear(
		peakDb(audio, echo),
		db(gap.amplitude * decayFactor),
		TOLERANCE.aboutLevel,
		"echo peak",
	);
});
