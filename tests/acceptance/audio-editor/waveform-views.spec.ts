import { expect, test } from "@openware/e2e";
import {
	choose,
	hasColour,
	importAudio,
	menuItem,
	openWith,
	type Picture,
	picture,
	reach,
	type Tool,
	themeColour,
	track,
	waveform,
} from "./support.ts";

function verticalScale(tool: Tool, trackName: string) {
	return track(tool, trackName).getByRole("region", { name: /^Vertical scale, / });
}

/** Right-clicks a track's vertical scale and chooses `item` from its menu. */
async function chooseFromScale(tool: Tool, trackName: string, item: string): Promise<void> {
	await verticalScale(tool, trackName).click({ button: "right" });
	await menuItem(tool, item).click();
}

/** The median reach of the waveform above and below the centre line, leaving out the outer tenths. */
function typicalReach(image: Picture): number {
	const columns = reach(image);
	const values = columns
		.slice(Math.floor(columns.length * 0.1), Math.ceil(columns.length * 0.9))
		.flatMap(({ above, below }) => [above, below])
		.sort((a, b) => a - b);
	return values[Math.floor(values.length / 2)] ?? 0;
}

test("audio.waveform-views.zoom", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await chooseFromScale(tool, "tone", "Zoom In");
	await expect(verticalScale(tool, "tone")).toHaveAccessibleName("Vertical scale, -0.5 to 0.5");
	await chooseFromScale(tool, "tone", "Reset Zoom");
	await expect(verticalScale(tool, "tone")).toHaveAccessibleName("Vertical scale, -1.0 to 1.0");
});

test("audio.waveform-views.db", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await chooseFromScale(tool, "tone", "Logarithmic (dB)");
	await expect(verticalScale(tool, "tone")).toHaveAccessibleName("Vertical scale, -60 dB to 0 dB");
	// About: 1 dB of the 60 dB scale, plus a pixel for the drawing.
	await expect
		.poll(
			async () => {
				const image = await picture(page, waveform(tool, "tone"));
				return Math.abs(typicalReach(image) - 0.9) - 2 / image.height;
			},
			{ message: "distance of the waveform's reach from nine tenths, less a pixel" },
		)
		.toBeLessThanOrEqual(1 / 60);
});

test("audio.waveform-views.half-wave", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await chooseFromScale(tool, "tone", "Half Wave");
	await expect(verticalScale(tool, "tone")).toHaveAccessibleName("Vertical scale, 0.0 to 1.0");
});

test("audio.waveform-views.clipping", async ({ page }) => {
	const tool = await openWith(page, "clipped.wav");
	await choose(tool, "View", "Show Clipping in Waveform");
	const danger = await themeColour(tool, "danger");
	await expect
		.poll(async () => hasColour(await picture(page, waveform(tool, "clipped")), danger), {
			message: "the clipped waveform shows the danger colour",
		})
		.toBe(true);
	await importAudio(page, tool, "tone.wav");
	await expect
		.poll(async () => typicalReach(await picture(page, waveform(tool, "tone"))))
		.toBeGreaterThan(0.3);
	expect(
		hasColour(await picture(page, waveform(tool, "tone")), danger),
		"tone's waveform shows the danger colour",
	).toBe(false);
});
