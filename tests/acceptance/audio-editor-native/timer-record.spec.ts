import { join } from "node:path";
import { decodeAudio, lengthSeconds, strongestFrequency } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	dialog,
	expect,
	expectNear,
	newFile,
	outputFolder,
	saveInDialog,
	setControl,
	settle,
	spans,
	TOLERANCE,
	test,
	trackNames,
} from "./support.ts";

const CLOCK = /(\d{1,2}):(\d{2}):(\d{2})/;

interface Timer {
	window: NativeLocator;
	/** Start Date and Time as the dialog showed it on opening. */
	shown: string;
	/** When it was read, in milliseconds. */
	read: number;
}

/** A date and time as the dialog shows it, moved on by whole `seconds` within its hour. */
function movedOn(shown: string, seconds: number): string {
	const match = CLOCK.exec(shown);
	if (match === null) throw new Error(`no time of day in "${shown}"`);
	const [time, hours = "", minutes = "", secs = ""] = match;
	const total = Number(minutes) * 60 + Number(secs) + seconds;
	if (total >= 3600) throw new Error(`${shown} and ${seconds} s more leave the hour`);
	const pad = (value: number) => String(value).padStart(2, "0");
	return shown.replace(time, `${hours}:${pad(Math.floor(total / 60))}:${pad(total % 60)}`);
}

/** A duration as the dialog shows it, such as 000 days 01 h 00 m 00 s, rewritten to `seconds` in the same layout. */
function durationLike(shown: string, seconds: number): string {
	const fields = [...shown.matchAll(/\d+/g)].filter((field) => shown[field.index - 1] !== ".");
	const last = fields.at(-1);
	if (last === undefined) throw new Error(`no duration in "${shown}"`);
	const zeroed = shown.replace(/\d/g, "0");
	const digits = String(seconds).padStart(last[0].length, "0");
	return zeroed.slice(0, last.index) + digits + zeroed.slice(last.index + last[0].length);
}

/** Opens Timer Recording, clear of the end of an hour, and reads its Start Date and Time. */
async function openTimerRecording(app: App): Promise<Timer> {
	const now = new Date();
	const left = 3600 - now.getMinutes() * 60 - now.getSeconds();
	if (left < 30) await settle((left + 1) * 1000);
	await choose(app, "Transport", "Recording", "Timer Record");
	const window = dialog(app, "Timer Recording");
	await window.waitFor("visible");
	const shown = await window.getByRole("textbox", { name: "Start Date and Time" }).text();
	return { window, shown, read: Date.now() };
}

/** Sets Start Date and Time `lead` seconds from now and returns that moment, in milliseconds. */
async function startIn(timer: Timer, lead: number): Promise<number> {
	const elapsed = Math.round((Date.now() - timer.read) / 1000);
	await timer.window
		.getByRole("textbox", { name: "Start Date and Time" })
		.fill(movedOn(timer.shown, elapsed + lead), "Tab");
	return Date.now() + lead * 1000;
}

test("audio.timer-record.export", async ({ app }) => {
	const timer = await openTimerRecording(app);
	const { window } = timer;
	const duration = window.getByRole("textbox", { name: "Duration" });
	await duration.fill(durationLike(await duration.text(), 1), "Tab");
	await setControl(window, "Enable Automatic Export", true);
	const folder = await outputFolder("timer");
	await button(window, "Select").last().click();
	await saveInDialog(app, join(folder, "timed.wav"));
	await startIn(timer, 2);
	await button(window, "OK").click();
	const file = await newFile(folder, new Set(), 10_000);
	expect(file.name, "the exported file").toBe("timed.wav");
	const audio = await decodeAudio(file.bytes);
	expect(lengthSeconds(audio), "seconds recorded").toBeGreaterThanOrEqual(0.8);
	expect(lengthSeconds(audio), "seconds recorded").toBeLessThanOrEqual(1.6);
	expectNear(
		strongestFrequency(audio, "whole") / 440,
		1,
		TOLERANCE.aboutFrequency,
		"frequency over 440 Hz",
	);
	await expect.poll(async () => (await trackNames(app)).length).toBe(1);
	const [recorded = ""] = await trackNames(app);
	expect((await spans(app, recorded)).length, "clips on the recorded track").toBeGreaterThan(0);
});

test("audio.timer-record.cancel", async ({ app }) => {
	const timer = await openTimerRecording(app);
	const start = await startIn(timer, 10);
	await button(timer.window, "OK").click();
	const progress = dialog(app, "Timer Recording Progress");
	await progress.waitFor("visible");
	await button(progress, "Cancel").click();
	await progress.waitFor("detached");
	await settle(Math.max(0, start + 1500 - Date.now()));
	expect(await trackNames(app), "tracks once the planned start has passed").toEqual([]);
});
