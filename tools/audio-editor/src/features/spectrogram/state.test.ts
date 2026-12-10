import type { AudioSpectrogram, AudioWaveTrack } from "@openware/tool-sdk/headless";
import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project, setProject } from "../../model/project.ts";
import { zoomBy } from "./state.ts";

/** A session with one second of a 1000 Hz sine at 8000 Hz, shown whole. */
function sine() {
	const tool = createSession();
	const samples = new Float32Array(8000).map(
		(_, i) => 0.5 * Math.sin((2 * Math.PI * 1000 * i) / 8000),
	);
	addTrack("sine", 8000, [samples]);
	setProject("view", { start: 0, end: 1 });
	const track = () => tool.state().tracks[0] as AudioWaveTrack;
	const drawn = async () => (await tool.run("track.spectrogram", { track: 0 })) as AudioSpectrogram;
	return { tool, track, drawn };
}

/** Where the brightest row lies, as a share of the height from the bottom. */
const brightest = (rows: readonly number[] = []) =>
	(rows.indexOf(Math.max(...rows)) + 0.5) / rows.length;

describe("spectrogram", () => {
	it("switches between waveform, spectrogram and both", async () => {
		const { tool, track } = sine();
		expect(track().view).toBe("waveform");
		await tool.run("track.view", { track: 0, view: "spectrogram" });
		await tool.run("track.multi-view", { track: 0 });
		expect(track().view).toBe("multi");
		await tool.run("track.multi-view", { track: 0 });
		expect(track().view).toBe("waveform");
	});

	it("draws a tone's row on a linear scale with every algorithm", async () => {
		const { tool, drawn } = sine();
		for (const algorithm of ["frequencies", "reassignment", "pitch-eac"]) {
			await tool.run("track.spectrogram-settings", { track: 0, scale: "linear", algorithm });
			const { scale, channels } = await drawn();
			expect(scale).toEqual({ bottom: 0, top: 4000 });
			expect(brightest(channels[0])).toBeCloseTo(0.25, 1);
		}
	});

	it("rejects settings it does not allow and zooms within the band", async () => {
		const { tool, track, drawn } = sine();
		await expect(
			tool.run("track.spectrogram-settings", { track: 0, windowSize: 1000 }),
		).rejects.toThrow();
		expect(track().spectrogram.windowSize).toBe(2048);
		await tool.run("track.spectrogram-settings", { track: 0, scale: "linear" });
		const [audio] = project.tracks;
		if (audio) zoomBy(audio, 0.5);
		expect((await drawn()).scale).toEqual({ bottom: 1000, top: 3000 });
	});
});
