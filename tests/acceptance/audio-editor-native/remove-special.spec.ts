import { isSilent, lengthSeconds } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	expect,
	expectNear,
	expectSpans,
	exportAudio,
	importEach,
	selectTime,
	TOLERANCE,
	test,
} from "./support.ts";

function editToolbar(app: App): NativeLocator {
	return app.getByRole("toolbar", { name: "Edit" });
}

test("audio.remove-special.leave-gap", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0.25, end: 0.75 });
	await choose(app, "Edit", "Remove Special", "Delete and leave gap");
	await expectSpans(app, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.750 to 1.000 s"]);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0.25, end: 0.75 }), "0.25 to 0.75 s is silent").toBe(true);
});

test("audio.remove-special.cut-gap", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0, end: 0.5 });
	await choose(app, "Edit", "Remove Special", "Cut and leave gap");
	await expectSpans(app, "tone", ["tone, 0.500 to 1.000 s"]);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: 0.5 }), "the first half is silent").toBe(true);
});

test("audio.remove-special.silence", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0, end: 1 });
	await button(editToolbar(app), "Silence audio selection").click();
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(isSilent(audio), "the file is silent").toBe(true);
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"]);
});

test("audio.remove-special.trim", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0.25, end: 0.75 });
	await button(editToolbar(app), "Trim audio outside selection").click();
	await expectSpans(app, "tone", ["tone, 0.250 to 0.750 s"]);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 0.75, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: 0.25 }), "the first 0.25 s is silent").toBe(true);
});
