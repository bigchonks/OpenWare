import { execFile } from "node:child_process";
import { appendFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { type Audio, strongestFrequency } from "@openware/e2e/audio";
import { DEVICES, recordOutput } from "@openware/e2e/native";
import {
	type App,
	choose,
	expect,
	expectNear,
	expectStatus,
	importEach,
	input,
	openMenuPath,
	press,
	settle,
	TOLERANCE,
	test,
} from "./support.ts";

const run = promisify(execFile);

/** The span in seconds from the first to the last sample of the first channel louder than -30 dBFS. */
function sounding(audio: Audio): { start: number; end: number } {
	const data = audio.channels[0] ?? new Float32Array();
	const loud = (sample: number) => Math.abs(sample) >= 10 ** (-30 / 20);
	const first = data.findIndex(loud);
	if (first < 0) throw new Error("the device received only silence");
	return {
		start: first / audio.sampleRate,
		end: (data.findLastIndex(loud) + 1) / audio.sampleRate,
	};
}

/** Opens an Audio Setup submenu and reads whether a device is listed in it and chosen, then closes it. */
async function deviceIn(
	app: App,
	submenu: string,
	device: string,
): Promise<{ listed: boolean; chosen: boolean }> {
	await openMenuPath(app, "Audio Setup", submenu, device);
	const item = app.getByRole("menuitemradio", { name: device });
	const listed = await item.waitFor("attached").then(
		() => true,
		() => false,
	);
	const chosen = listed && (await item.isChecked());
	await input.press("Escape");
	await input.press("Escape");
	await settle();
	return { listed, chosen };
}

/** Adds a playback device to the running session, as PulseAudio and the app's ALSA file list it, and returns its removal. */
async function addOutputDevice(app: App, name: string): Promise<() => Promise<void>> {
	const sink = name.toLowerCase().replaceAll(" ", "_");
	const { stdout } = await run("pactl", [
		"load-module",
		"module-null-sink",
		`sink_name=${sink}`,
		`sink_properties='device.description="${name}"'`,
	]);
	await appendFile(
		join(app.home, ".asoundrc"),
		`pcm."${name}" { type pulse; device ${sink}; hint { show on; description "${name}" } }\n`,
	);
	return async () => {
		await run("pactl", ["unload-module", stdout.trim()]);
	};
}

test("audio.devices.list", async ({ app }) => {
	const output = await deviceIn(app, "Playback Device", DEVICES.output);
	const recording = await deviceIn(app, "Recording Device", DEVICES.input);
	expect(output, "Test Output in Audio Setup > Playback Device").toEqual({
		listed: true,
		chosen: true,
	});
	expect(recording, "Test Input in Audio Setup > Recording Device").toEqual({
		listed: true,
		chosen: true,
	});
});

test("audio.devices.output", async ({ app }) => {
	await importEach(app, "tone.wav");
	const recording = await recordOutput();
	await press(app, "Space");
	await expectStatus(app, "Playing.");
	await expectStatus(app, "Stopped.");
	await settle(500);
	const heard = await recording.stop();
	const tone = sounding(heard);
	expectNear(tone.end - tone.start, 1, TOLERANCE.aboutLength, "seconds of tone received");
	expectNear(
		strongestFrequency(heard, tone) / 440,
		1,
		TOLERANCE.aboutFrequency,
		"frequency received over 440 Hz",
	);
});

test("audio.devices.rescan", async ({ app }) => {
	const remove = await addOutputDevice(app, "Test Output 2");
	try {
		await choose(app, "Audio Setup", "Rescan Audio Devices");
		await settle(1000);
		const added = await deviceIn(app, "Playback Device", "Test Output 2");
		expect(added.listed, "Test Output 2 in Audio Setup > Playback Device").toBe(true);
	} finally {
		await remove();
	}
});
