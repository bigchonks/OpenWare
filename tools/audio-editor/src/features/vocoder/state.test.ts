import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

const tone = (hz: number) =>
	Float32Array.from({ length: 8000 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / 8000));

describe("Vocoder", () => {
	it("keeps the voice in the left channel when only the right is asked for", async () => {
		const tool = createSession();
		addTrack("stereo", 8000, [tone(440), tone(1000)]);
		await tool.run("select.all");
		await tool.run("effect.vocoder", { outputChoice: "right-only" });
		const [left, right] = project.tracks[0]?.channels ?? [];
		expect(left).toEqual(tone(440));
		expect(right).not.toEqual(tone(1000));
	});
});
