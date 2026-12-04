import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	expect,
	expectNear,
	expectStatus,
	focusTool,
	hasColour,
	importEach,
	input,
	picture,
	press,
	settle,
	TOLERANCE,
	test,
	themeColours,
} from "./support.ts";

function meter(app: App, name: "Playback meter" | "Recording meter"): NativeLocator {
	return app.getByRole("status", { name });
}

/** The levels in dB a meter reads, one per channel. */
async function meterLevels(locator: NativeLocator): Promise<number[]> {
	const text = (await locator.text()).replaceAll("−", "-");
	return [...text.matchAll(/(-?\d+(?:\.\d+)?)\s*dB/g)].map((match) => Number(match[1]));
}

/** Whether every level a meter reads is within the "about" tolerance of -6 dB. */
async function readsAboutMinusSix(locator: NativeLocator): Promise<boolean> {
	const levels = await meterLevels(locator);
	return levels.length > 0 && levels.every((level) => Math.abs(level + 6) <= TOLERANCE.aboutLevel);
}

/** Whether the Playback Meter toolbar shows the theme's danger colour, as a clip indicator does. */
async function showsClip(app: App): Promise<boolean> {
	const image = await picture(app.getByRole("toolbar", { name: "Playback Meter" }));
	return (await themeColours("danger")).some((colour) => hasColour(image, colour));
}

test("audio.meters.level", async ({ app }) => {
	await importEach(app, "tone.wav");
	await focusTool(app);
	await input.press("Space");
	await settle(500);
	const levels = await meterLevels(meter(app, "Playback meter"));
	expect(levels.length, "levels the meter reads").toBeGreaterThan(0);
	for (const level of levels) expectNear(level, -6, TOLERANCE.aboutLevel, "the meter's peak");
});

test("audio.meters.clip", async ({ app }) => {
	await importEach(app, "clipped.wav");
	expect(await showsClip(app), "the clip indicator before playing").toBe(false);
	await press(app, "Space");
	await expectStatus(app, "Playing.");
	await expectStatus(app, "Stopped.");
	await expect.poll(() => showsClip(app), { message: "the clip indicator" }).toBe(true);
	await meter(app, "Playback meter").click();
	await expect
		.poll(() => showsClip(app), { message: "the clip indicator after the click" })
		.toBe(false);
});

test("audio.meters.input", async ({ app }) => {
	const recording = meter(app, "Recording meter");
	await recording.click();
	await expect
		.poll(() => readsAboutMinusSix(recording), {
			message: "the Recording meter reads a peak of about -6 dB",
		})
		.toBe(true);
});
