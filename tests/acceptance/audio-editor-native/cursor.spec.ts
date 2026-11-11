import {
	type App,
	choose,
	expect,
	expectSpans,
	importEach,
	press,
	selectAll,
	selectionField,
	selectTime,
	setCursor,
	test,
} from "./support.ts";

/** Expects a Selection toolbar field to read `time`, such as 00:00:02.000. */
async function expectField(app: App, field: string, time: string): Promise<void> {
	await expect.poll(() => selectionField(app, field).text(), field).toBe(time);
}

/** Expects the selection to be a cursor, both Selection toolbar fields reading `time`. */
async function expectCursor(app: App, time: string): Promise<void> {
	await expectField(app, "Selection start", time);
	await expectField(app, "Selection end", time);
}

async function detachAtSilences(app: App): Promise<void> {
	await selectAll(app);
	await choose(app, "Edit", "Audio Clips", "Detach at Silences");
	await expectSpans(app, "gap", ["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
}

test("audio.cursor.jumps", async ({ app }) => {
	await importEach(app, "gap.wav");
	await setCursor(app, { track: "gap", at: 0 });
	await press(app, ".", ".");
	await expectField(app, "Selection start", "00:00:02.000");
	await press(app, ",");
	await expectField(app, "Selection start", "00:00:01.000");
});

test("audio.cursor.track-ends", async ({ app }) => {
	await importEach(app, "gap.wav");
	await setCursor(app, { track: "gap", at: 1 });
	await press(app, "K");
	await expectCursor(app, "00:00:03.000");
	await press(app, "J");
	await expectCursor(app, "00:00:00.000");
});

test("audio.cursor.boundaries", async ({ app }) => {
	await importEach(app, "gap.wav");
	await detachAtSilences(app);
	await setCursor(app, { track: "gap", at: 0 });
	await choose(app, "Transport", "Cursor to", "Next Clip Boundary");
	await expectCursor(app, "00:00:00.500");
	await choose(app, "Transport", "Cursor to", "Next Clip Boundary");
	await expectCursor(app, "00:00:02.500");
});

test("audio.cursor.collapse", async ({ app }) => {
	await importEach(app, "gap.wav");
	await selectTime(app, { track: "gap", start: 1, end: 2 });
	await press(app, "ArrowRight");
	await expectCursor(app, "00:00:02.000");
});
