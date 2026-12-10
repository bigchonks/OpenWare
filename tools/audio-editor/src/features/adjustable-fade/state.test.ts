import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

/** Five full-level samples faded with `settings`, rounded. */
async function faded(settings: Record<string, unknown>): Promise<string> {
	const tool = createSession();
	addTrack("level", 5, [new Float32Array(5).fill(1)]);
	await tool.run("select.all");
	await tool.run("effect.adjustable-fade", settings);
	return Array.from(
		project.tracks[0]?.channels[0] ?? [],
		(x) => Math.round(x * 1000) / 1000,
	).join();
}

test("Adjustable Fade runs between its start and end levels, in percent or dB, up or down", async () => {
	expect(await faded({ start: 50, end: 100 })).toBe("0.5,0.625,0.75,0.875,1");
	expect(await faded({ fadeType: "fade-down", startEndAs: "db-gain", start: -20, end: 0 })).toBe(
		"1,0.562,0.316,0.178,0.1",
	);
	expect(await faded({ fadeType: "s-curve-up" })).toBe("0,0.146,0.5,0.854,1");
});

test("A Handy Preset overrides the other settings", async () => {
	expect(await faded({ handyPresets: "linear-out", start: 50 })).toBe("1,0.75,0.5,0.25,0");
});
