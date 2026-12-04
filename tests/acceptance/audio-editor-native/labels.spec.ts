import { lengthSeconds } from "@openware/e2e/audio";
import {
	type App,
	expect,
	expectNear,
	expectSelection,
	expectSpans,
	expectStatus,
	expectTracks,
	exportAudio,
	importEach,
	input,
	pointAt,
	press,
	type Span,
	selectAll,
	selectTime,
	setCursor,
	settle,
	spans,
	TOLERANCE,
	test,
	track,
	trackButton,
	trackNames,
	typeTime,
	waveform,
} from "./support.ts";

/** Types into the label text a new label opens for typing, then presses Enter. */
async function typeLabel(app: App, text: string): Promise<void> {
	const field = app.getByRole("textbox", { name: "Label text" });
	await expect
		.poll(async () => (await field.states()).has("focused"), "Label text has the focus")
		.toBe(true);
	await input.type(text);
	await input.press("Enter");
	await settle();
}

/** Adds a label at the selection with Ctrl+B and types its text. */
async function addLabel(app: App, text: string): Promise<void> {
	await press(app, "ControlOrMeta+B");
	await typeLabel(app, text);
}

async function expectSelected(app: App, name: string, selected: boolean): Promise<void> {
	await expect.poll(() => trackButton(app, name, name).isPressed()).toBe(selected);
}

/** The first clip or label named `name` on any track. */
async function findSpan(app: App, name: string): Promise<Span | undefined> {
	for (const trackName of await trackNames(app)) {
		const found = (await spans(app, trackName)).find((span) => span.name === name);
		if (found !== undefined) return found;
	}
	return undefined;
}

test("audio.labels.add", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0.2, end: 0.4 });
	await press(app, "ControlOrMeta+B");
	await typeLabel(app, "Intro");
	await expectTracks(app, ["tone", "Labels 1"]);
	await expectSpans(app, "Labels 1", ["Intro, 0.200 to 0.400 s"]);
});

test("audio.labels.point", async ({ app }) => {
	await importEach(app, "tone.wav");
	await setCursor(app, { track: "tone", at: 0.5 });
	await press(app, "ControlOrMeta+B");
	await typeLabel(app, "Mark");
	await expectSpans(app, "Labels 1", ["Mark, 0.500 s"]);
});

test("audio.labels.drag", async ({ app }) => {
	await importEach(app, "tone.wav");
	await setCursor(app, { track: "tone", at: 0.5 });
	await addLabel(app, "Mark");
	const label = await track(app, "Labels 1")
		.getByRole("group", { name: "Mark, 0.500 s" })
		.boundingBox();
	const y = label.y + label.height - 3;
	const from = await pointAt(app, waveform(app, "tone"), 0.5);
	const to = await pointAt(app, waveform(app, "tone"), 0.7);
	await input.drag({ x: from.x, y }, { x: to.x, y });
	await expectSpans(app, "Labels 1", ["Mark, 0.700 s"]);
});

test("audio.labels.cut-with", async ({ app }) => {
	await importEach(app, "tone.wav");
	await setCursor(app, { track: "tone", at: 0.8 });
	await addLabel(app, "L1");
	await selectAll(app);
	await typeTime(app, "Selection start", 0.2);
	await typeTime(app, "Selection end", 0.4);
	await expectSelection(app, 0.2, 0.4);
	await expectSelected(app, "tone", true);
	await expectSelected(app, "Labels 1", true);
	await press(app, "ControlOrMeta+X");
	await expectSpans(app, "Labels 1", ["L1, 0.600 s"]);
	await expectSpans(app, "tone", ["tone, 0.000 to 0.200 s", "tone, 0.200 to 0.800 s"]);
	expectNear(lengthSeconds(await exportAudio(app)), 0.8, TOLERANCE.length, "length");
});

test("audio.labels.cut-without", async ({ app }) => {
	await importEach(app, "tone.wav");
	await setCursor(app, { track: "tone", at: 0.8 });
	await addLabel(app, "L1");
	await selectTime(app, { track: "tone", start: 0.2, end: 0.4 });
	await expectSelected(app, "Labels 1", false);
	await press(app, "ControlOrMeta+X");
	await expect.poll(async () => (await spans(app, "tone")).at(-1)?.end).toBe(0.8);
	await expectSpans(app, "Labels 1", ["L1, 0.800 s"]);
});

test("audio.labels.next", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectTime(app, { track: "tone", start: 0.2, end: 0.4 });
	await addLabel(app, "Intro");
	await setCursor(app, { track: "tone", at: 0.7 });
	await trackButton(app, "Labels 1", "Labels 1").click({ modifiers: ["ControlOrMeta"] });
	await addLabel(app, "Mark");
	await expectSpans(app, "Labels 1", ["Intro, 0.200 to 0.400 s", "Mark, 0.700 s"]);
	await setCursor(app, { track: "tone", at: 0 });
	await press(app, "Alt+ArrowRight");
	await expectSelection(app, 0.2, 0.4);
	await press(app, "Alt+ArrowRight");
	await expectSelection(app, 0.7, 0.7);
	await press(app, "Alt+ArrowLeft");
	await expectSelection(app, 0.2, 0.4);
});

test("audio.labels.while-playing", async ({ app }) => {
	await importEach(app, "gap.wav");
	await press(app, "Space");
	await expectStatus(app, "Playing.");
	await settle(1000);
	await press(app, "ControlOrMeta+M");
	await typeLabel(app, "Here");
	await expect.poll(async () => (await findSpan(app, "Here")) !== undefined).toBe(true);
	const label = (await findSpan(app, "Here")) as Span;
	expect(label.start, "the label's start").toBeGreaterThanOrEqual(0.8);
	expect(label.end, "the label's end").toBeLessThanOrEqual(1.5);
});
