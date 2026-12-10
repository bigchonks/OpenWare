import type { AudioState } from "@openware/tool-sdk/headless";
import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";
import { nextPeak } from "./logic/next-peak.ts";
import { spectrumOf } from "./logic/spectrum-of.ts";

const RATE = 8000;
/** A session holding one second of 200 Hz and 1500 Hz sines at 8000 Hz, all selected. */
async function chord() {
	const tool = createSession();
	const at = (hz: number, i: number) => 0.25 * Math.sin((2 * Math.PI * hz * i) / RATE);
	addTrack("chord", RATE, [
		Float32Array.from({ length: RATE }, (_, i) => at(200, i) + at(1500, i)),
	]);
	await tool.run("select.all");
	const band = () => [tool.state().selection.low, tool.state().selection.high];
	return { tool, band };
}

describe("spectral selection", () => {
	it("selects frequencies, keeps an edge left out and orders the edges", async () => {
		const { tool, band } = await chord();
		expect(band()).toEqual([null, null]);
		await tool.run("select.frequencies", { low: 300, high: 100 });
		expect(band()).toEqual([100, 300]);
		await tool.run("select.frequencies", { high: 400 });
		expect(band()).toEqual([100, 400]);
		await expect(tool.run("select.frequencies", { low: -5 })).rejects.toThrow();
	});

	it("toggles the selected frequencies off and back on", async () => {
		const { tool, band } = await chord();
		await tool.run("select.frequencies", { low: 150, high: 250 });
		await tool.run("select.spectral-toggle");
		expect(band()).toEqual([null, null]);
		await tool.run("select.spectral-toggle");
		expect(band()).toEqual([150, 250]);
	});

	it("moves to the next peak up and down, keeping the width in octaves", async () => {
		const { tool, band } = await chord();
		await tool.run("select.frequencies", { low: 100, high: 400 });
		await tool.run("select.next-higher-peak");
		const [low = 0, high = 0] = band() as number[];
		expect(Math.sqrt(low * high)).toBeCloseTo(1500, -1);
		expect(high / low).toBeCloseTo(4);
		await tool.run("select.next-lower-peak");
		const [down = 0, up = 0] = band() as number[];
		expect(Math.sqrt(down * up)).toBeCloseTo(200, -1);
	});

	it("shows the mode in the state", async () => {
		const { tool } = await chord();
		const mode = () => (tool.state() as AudioState).view.spectralSelectionMode;
		expect(mode()).toBe("low-high");
		await tool.run("view.spectral-selection-mode", { mode: "center-width" });
		expect(mode()).toBe("center-width");
		await expect(tool.run("view.spectral-selection-mode", { mode: "wide" })).rejects.toThrow();
	});
});

describe("nextPeak", () => {
	it("finds no peak beyond the last one", () => {
		const power = spectrumOf(
			[Float32Array.from({ length: 2048 }, (_, i) => Math.sin(i / 4))],
			1024,
		);
		const binHz = RATE / 1024;
		expect(nextPeak(power, binHz, 100, true)).toBeCloseTo(RATE / (8 * Math.PI), -1);
		expect(nextPeak(power, binHz, 1000, true)).toBeUndefined();
	});
});
