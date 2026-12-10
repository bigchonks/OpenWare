import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";
import { BANDS, bandName } from "./state.ts";

const tone = (hz: number) =>
	Float32Array.from({ length: 44100 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / 44100));

describe("Graphic EQ", () => {
	it("has 31 sliders named in Hz and kHz, all at 0 dB at first", async () => {
		const tool = createSession();
		addTrack("tone", 44100, [tone(1000)]);
		await tool.run("select.all");
		const { bands } = (await tool.run("effect.settings", { effect: "effect.graphic-eq" })) as {
			bands: Record<string, number>;
		};
		expect(Object.values(bands)).toEqual(new Array(31).fill(0));
		expect([BANDS.length, bandName(31), bandName(1250)]).toEqual([31, "31 Hz", "1.25 kHz"]);
	});
});
