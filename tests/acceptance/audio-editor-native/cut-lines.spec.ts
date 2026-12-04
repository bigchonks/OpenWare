import { lengthSeconds, sameSamples } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	dialog,
	expect,
	expectNear,
	exportAudio,
	fixtureAudio,
	importEach,
	selectTime,
	setControl,
	spans,
	TOLERANCE,
	test,
	track,
} from "./support.ts";

/** Imports tone.wav, checks Enable cut lines on the Tracks Behaviors page and selects 0.25 to 0.75 s. */
async function importWithCutLines(app: App): Promise<void> {
	await importEach(app, "tone.wav");
	await choose(app, "Edit", "Preferences");
	const window = dialog(app, "Preferences");
	await window
		.getByRole("tablist", { name: "Pages" })
		.getByRole("tab", { name: "Tracks Behaviors" })
		.click();
	const panel = window.getByRole("tabpanel", { name: "Tracks Behaviors" });
	await panel.waitFor("visible");
	await setControl(panel, "Enable cut lines", true);
	await button(window, "OK").click();
	await window.waitFor("hidden");
	await selectTime(app, { track: "tone", start: 0.25, end: 0.75 });
}

function cutLine(app: App): NativeLocator {
	return button(track(app, "tone"), "Cut line at 0.250 s");
}

async function trackEnd(app: App): Promise<number> {
	return Math.max(0, ...(await spans(app, "tone")).map((span) => span.end));
}

test("audio.cut-lines.restore", async ({ app }) => {
	await importWithCutLines(app);
	await choose(app, "Edit", "Cut");
	await expect.poll(() => cutLine(app).isVisible()).toBe(true);
	await expect.poll(() => trackEnd(app)).toBe(0.5);
	await cutLine(app).click();
	const audio = await exportAudio(app);
	const tone = await fixtureAudio("tone.wav");
	expect(audio.channels).toHaveLength(tone.channels.length);
	expect(sameSamples(audio.channels[0] as Float32Array, tone.channels[0] as Float32Array)).toBe(
		true,
	);
});

test("audio.cut-lines.remove", async ({ app }) => {
	await importWithCutLines(app);
	await choose(app, "Edit", "Cut");
	await expect.poll(() => cutLine(app).isVisible()).toBe(true);
	await cutLine(app).click({ button: "right" });
	await expect.poll(() => cutLine(app).count()).toBe(0);
	expectNear(lengthSeconds(await exportAudio(app)), 0.5, TOLERANCE.length, "length");
});
