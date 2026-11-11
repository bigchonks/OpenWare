import {
	type App,
	audioPosition,
	expect,
	expectSelection,
	expectStatus,
	focusTool,
	importEach,
	input,
	press,
	readSelection,
	selectionField,
	selectTime,
	setCursor,
	settle,
	statusText,
	test,
} from "./support.ts";

/** Reads the audio position for as long as the status bar reads Playing., up to `limit` seconds. */
async function positionsWhilePlaying(app: App, limit: number): Promise<number[]> {
	const started = Date.now();
	const positions: number[] = [];
	while (Date.now() - started < limit * 1000) {
		const position = await audioPosition(app);
		if (!(await statusText(app)).includes("Playing.")) break;
		positions.push(position);
	}
	return positions;
}

/** Presses Space with the focus in the main window and returns when it was pressed, in milliseconds. */
async function pressSpace(app: App): Promise<number> {
	await focusTool(app);
	const pressed = Date.now();
	await input.press("Space");
	return pressed;
}

async function expectField(app: App, name: string, value: string): Promise<void> {
	await expect.poll(() => selectionField(app, name).text()).toBe(value);
}

test("audio.playback.play", async ({ app }) => {
	await importEach(app, "tone.wav");
	const pressed = await pressSpace(app);
	await expectStatus(app, "Playing.");
	const positions = await positionsWhilePlaying(app, 1.5);
	await expectStatus(app, "Stopped.");
	const seconds = (Date.now() - pressed) / 1000;
	expect(positions.at(-1) ?? 0, "the audio position advances").toBeGreaterThan(positions[0] ?? 0);
	expect(Math.max(...positions), "playback reaches the project's end").toBeGreaterThan(0.9);
	expect(seconds, "seconds from Space until Stopped.").toBeLessThanOrEqual(1.5);
});

test("audio.playback.selection", async ({ app }) => {
	await importEach(app, "gap.wav");
	await selectTime(app, { track: "gap", start: 1, end: 1.5 });
	const pressed = await pressSpace(app);
	await expectStatus(app, "Playing.");
	const positions = await positionsWhilePlaying(app, 2);
	await expectStatus(app, "Stopped.");
	const seconds = (Date.now() - pressed) / 1000;
	for (const position of positions) {
		expect(position, "audio position while playing").toBeGreaterThanOrEqual(0.999);
		expect(position, "audio position while playing").toBeLessThanOrEqual(1.501);
	}
	expect(Math.max(...positions), "playback reaches the selection's end").toBeGreaterThan(1.4);
	expect(seconds, "seconds from Space until Stopped.").toBeGreaterThanOrEqual(0.45);
	expect(seconds, "seconds from Space until Stopped.").toBeLessThanOrEqual(1);
});

test("audio.playback.set-cursor", async ({ app }) => {
	await importEach(app, "gap.wav");
	await press(app, "Space");
	await expectStatus(app, "Playing.");
	await settle(1000);
	await press(app, "X");
	await expectStatus(app, "Stopped.");
	const [start] = await readSelection(app);
	expect(start).toBeGreaterThanOrEqual(0.8);
	expect(start).toBeLessThanOrEqual(1.5);
});

test("audio.playback.pause", async ({ app }) => {
	await importEach(app, "gap.wav");
	await press(app, "Space");
	await expectStatus(app, "Playing.");
	await press(app, "P");
	await expectStatus(app, "Paused.");
	const paused = await audioPosition(app);
	await settle(1000);
	await expectStatus(app, "Paused.");
	expect(await audioPosition(app), "audio position while paused").toBeCloseTo(paused, 3);
	await press(app, "P");
	await expectStatus(app, "Playing.");
	const resumed = await audioPosition(app);
	expect(resumed, "audio position on resuming").toBeGreaterThanOrEqual(paused - 0.0005);
	expect(resumed, "audio position on resuming").toBeLessThan(paused + 0.5);
	await expect.poll(() => audioPosition(app)).toBeGreaterThan(resumed);
});

test("audio.playback.ends", async ({ app }) => {
	await importEach(app, "gap.wav");
	await setCursor(app, { track: "gap", at: 1 });
	await press(app, "End");
	await expectSelection(app, 3, 3);
	await expectField(app, "Selection start", "00:00:03.000");
	await press(app, "Shift+Home");
	await expectField(app, "Selection start", "00:00:00.000");
	await expectField(app, "Selection end", "00:00:03.000");
});
