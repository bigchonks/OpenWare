import { type Audio, bandDb, lengthSeconds, rmsDb, strongestFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { emptyEditor, expectNear, exported, hundredths, random, TOLERANCE } from "./support.ts";

/** A Risset Drum of a second with `settings`, exported from a project of its own. */
async function drum(settings: Record<string, number>): Promise<Audio> {
	const tool = await emptyEditor();
	await tool.run("generate.risset-drum", { decay: 1, ...settings });
	return exported(tool);
}

test("audio.risset-drum.decay", async () => {
	const values = random("audio.risset-drum.decay");
	const decay = hundredths(values, 1.5, 2.5);
	const tool = await emptyEditor();
	await tool.run("generate.risset-drum", { decay });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), decay, decay * TOLERANCE.aboutLength, "length");
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %"), "fall").toBeGreaterThanOrEqual(20);

	// Without noise, Frequency moves the whole drum.
	const frequency = values.int(100, 300);
	const low = await drum({ frequency, amountOfNoiseInMix: 0 });
	const high = await drum({ frequency: 2 * frequency, amountOfNoiseInMix: 0 });
	const ratio = strongestFrequency(high) / strongestFrequency(low);
	expectNear(ratio, 2, 0.1, "the strongest frequency at twice Frequency, over the one before");

	// Noise alone lies mostly in its band.
	const centre = values.int(2000, 4000);
	const noise = await drum({
		amountOfNoiseInMix: 100,
		centerFrequencyOfNoise: centre,
		widthOfNoiseBand: 200,
	});
	const inside = bandDb(noise, centre - 200, centre + 200);
	expect(inside, "the noise below its band").toBeGreaterThan(bandDb(noise, 0, centre - 200));
	expect(inside, "the noise above its band").toBeGreaterThan(bandDb(noise, centre + 200, 20_000));
});
