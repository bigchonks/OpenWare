import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	choose,
	expect,
	hasColour,
	importEach,
	menuItem,
	type Picture,
	picture,
	reach,
	test,
	themeColours,
	track,
	waveform,
} from "./support.ts";

function verticalScale(app: App, trackName: string): NativeLocator {
	return track(app, trackName).getByRole("region", { name: /^Vertical scale, / });
}

/** Right-clicks a track's vertical scale and chooses `item` from its menu. */
async function chooseFromScale(app: App, trackName: string, item: string): Promise<void> {
	await verticalScale(app, trackName).click({ button: "right" });
	await menuItem(app, item).click();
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

/** Whether a picture shows the danger colour of either theme. */
async function showsDanger(image: Picture): Promise<boolean> {
	return (await themeColours("danger")).some((colour) => hasColour(image, colour));
}

test("audio.waveform-views.zoom", async ({ app }) => {
	await importEach(app, "tone.wav");
	await chooseFromScale(app, "tone", "Zoom In");
	await expect.poll(() => verticalScale(app, "tone").name()).toBe("Vertical scale, -0.5 to 0.5");
	await chooseFromScale(app, "tone", "Reset Zoom");
	await expect.poll(() => verticalScale(app, "tone").name()).toBe("Vertical scale, -1.0 to 1.0");
});

test("audio.waveform-views.db", async ({ app }) => {
	await importEach(app, "tone.wav");
	await chooseFromScale(app, "tone", "Logarithmic (dB)");
	await expect.poll(() => verticalScale(app, "tone").name()).toBe("Vertical scale, -60 dB to 0 dB");
	// About: 1 dB of the 60 dB scale, plus a pixel for the drawing.
	await expect
		.poll(
			async () => {
				const image = await picture(waveform(app, "tone"));
				return Math.abs(typicalReach(image) - 0.9) - 2 / image.height;
			},
			{ message: "distance of the waveform's reach from nine tenths, less a pixel" },
		)
		.toBeLessThanOrEqual(1 / 60);
});

test("audio.waveform-views.half-wave", async ({ app }) => {
	await importEach(app, "tone.wav");
	await chooseFromScale(app, "tone", "Half Wave");
	await expect.poll(() => verticalScale(app, "tone").name()).toBe("Vertical scale, 0.0 to 1.0");
});

test("audio.waveform-views.clipping", async ({ app }) => {
	await importEach(app, "clipped.wav");
	await choose(app, "View", "Show Clipping in Waveform");
	await expect
		.poll(async () => showsDanger(await picture(waveform(app, "clipped"))), {
			message: "the clipped waveform shows the danger colour",
		})
		.toBe(true);
	await importEach(app, "tone.wav");
	await expect
		.poll(async () => typicalReach(await picture(waveform(app, "tone"))))
		.toBeGreaterThan(0.3);
	expect(
		await showsDanger(await picture(waveform(app, "tone"))),
		"tone's waveform shows the danger colour",
	).toBe(false);
});
