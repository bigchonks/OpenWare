import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	audioPosition,
	button,
	expect,
	expectSelection,
	expectStatus,
	importEach,
	input,
	pointAt,
	press,
	selectTime,
	settle,
	test,
	visibleRange,
	waveform,
} from "./support.ts";

/** The Enable Looping toggle in the Transport toolbar. */
function enableLooping(app: App): NativeLocator {
	return button(app.getByRole("toolbar", { name: "Transport" }), "Enable Looping");
}

/** Drags along the Timeline between the x positions of two times on the gap track. */
async function dragTimeline(app: App, from: number, to: number): Promise<void> {
	const box = await app.getByRole("region", { name: /^Timeline, / }).boundingBox();
	const y = box.y + box.height / 2;
	const start = await pointAt(app, waveform(app, "gap"), from);
	const end = await pointAt(app, waveform(app, "gap"), to);
	await input.drag({ x: start.x, y }, { x: end.x, y });
	await settle();
}

/** Expects the audio position, read once, between `start` and `end`, widened by `margin`. */
async function expectPositionWithin(
	app: App,
	start: number,
	end: number,
	margin = 0,
): Promise<void> {
	const position = await audioPosition(app);
	expect(position, "audio position").toBeGreaterThanOrEqual(start - margin);
	expect(position, "audio position").toBeLessThanOrEqual(end + margin);
}

test("audio.looping.selection", async ({ app }) => {
	await importEach(app, "gap.wav");
	await selectTime(app, { track: "gap", start: 1, end: 1.5 });
	await press(app, "Shift+L", "Space");
	await settle(1500);
	await expect.poll(() => enableLooping(app).isPressed()).toBe(true);
	await expectStatus(app, "Playing.");
	await expectPositionWithin(app, 1, 1.5);
});

test("audio.looping.timeline", async ({ app }) => {
	await importEach(app, "gap.wav");
	const [from, to] = await visibleRange(app);
	await dragTimeline(app, 0.5, 1);
	await press(app, "Space");
	await settle(1000);
	await expect.poll(() => enableLooping(app).isPressed()).toBe(true);
	await expectStatus(app, "Playing.");
	await expectPositionWithin(app, 0.5, 1, (to - from) / 100);
});

test("audio.looping.clear", async ({ app }) => {
	await importEach(app, "gap.wav");
	await selectTime(app, { track: "gap", start: 0.5, end: 1 });
	await press(app, "Shift+L", "Home");
	await expect.poll(() => enableLooping(app).isPressed()).toBe(true);
	await expectSelection(app, 0, 0);
	await press(app, "Shift+Alt+L", "Space");
	await expect.poll(() => enableLooping(app).isPressed()).toBe(false);
	await expect
		.poll(() => audioPosition(app), { intervals: [100], timeout: 5_000 })
		.toBeGreaterThan(2.5);
	await expectStatus(app, "Stopped.");
});
