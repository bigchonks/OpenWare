import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

test("Measure RMS reads Left, Right and Stereo for a stereo track, counting time outside its clips as silence", async () => {
	const tool = createSession();
	addTrack("stereo", 4, [new Float32Array(4).fill(1), new Float32Array(4).fill(0.5)]);
	await tool.run("select.all");
	const result = await tool.run("analyze.measure-rms");
	expect(result).toEqual({
		rms: [0, 20 * Math.log10(0.5), 10 * Math.log10(0.625)],
		message: "Left 0.00 dB, Right -6.02 dB, Stereo -2.04 dB",
	});
	await tool.run("select.time", { start: 0, end: 2, tracks: [0] });
	expect(await tool.run("analyze.measure-rms")).toHaveProperty(
		"message",
		"Left -3.01 dB, Right -9.03 dB, Stereo -5.05 dB",
	);
});
test("Measure RMS asks for audio when none is selected", async () => {
	const tool = createSession();
	addTrack("mono", 4, [new Float32Array(4)]);
	await expect(tool.run("analyze.measure-rms")).rejects.toThrow("Select the audio for Measure RMS");
});
