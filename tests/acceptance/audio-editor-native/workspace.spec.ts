import {
	type App,
	background,
	button,
	choose,
	chooseFiles,
	expect,
	expectNear,
	expectSpans,
	expectStatus,
	expectTracks,
	expectVisibleRange,
	importAudio,
	importEach,
	type Picture,
	picture,
	pixel,
	settle,
	test,
	trackArea,
	trackButton,
	waveform,
} from "./support.ts";

/** The top and bottom of what is drawn within shares of a picture's width and height, as shares of its height. */
function drawnExtent(
	image: Picture,
	[left, right]: [number, number],
	[upper, lower]: [number, number],
): { top: number; bottom: number } | undefined {
	const back = background(image);
	let top = image.height;
	let bottom = -1;
	for (let x = Math.round(left * image.width); x < Math.round(right * image.width); x++) {
		for (let y = Math.round(upper * image.height); y < Math.round(lower * image.height); y++) {
			const colour = pixel(image, x, y);
			if (Math.hypot(...colour.map((value, i) => value - (back[i] ?? 0))) > 60) {
				top = Math.min(top, y);
				bottom = Math.max(bottom, y);
			}
		}
	}
	return bottom < 0 ? undefined : { top: top / image.height, bottom: bottom / image.height };
}

/** What the alert says: its name and the text it carries. */
async function alertText(app: App): Promise<string> {
	const alert = app.getByRole("alert").first();
	if ((await alert.count()) === 0) return "";
	return `${await alert.name()} ${await alert.text()}`;
}

test("audio.workspace.import", async ({ app }) => {
	await importAudio(app, "tone.wav");
	await expectTracks(app, ["tone"]);
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"]);
	await expect.poll(() => trackButton(app, "tone", "tone").isPressed()).toBe(false);
	await expectVisibleRange(app, 0, 1);
	await expectStatus(app, "Stopped.");
});

test("audio.workspace.start", async ({ app }) => {
	await button(trackArea(app), "Import audio").click();
	await chooseFiles(app, ["gap.wav"]);
	await expectTracks(app, ["gap"]);
	await expectSpans(app, "gap", ["gap, 0.000 to 3.000 s"]);
});

test("audio.workspace.several", async ({ app }) => {
	await importEach(app, "tone.wav");
	await importAudio(app, "gap.wav", "stereo.wav");
	await expectTracks(app, ["tone", "gap", "stereo"]);
	await waveform(app, "stereo").waitFor("visible");
	await settle();
	const image = await picture(waveform(app, "stereo"));
	const left = drawnExtent(image, [0.1, 0.9], [0.02, 0.45]);
	const right = drawnExtent(image, [0.1, 0.9], [0.55, 0.98]);
	expect(left, "the upper row draws the left channel").toBeDefined();
	expect(right, "the lower row draws the right channel").toBeDefined();
	expectNear(((left?.top ?? 0) + (left?.bottom ?? 0)) / 2, 0.25, 0.06, "centre of the upper row");
	expectNear(((right?.top ?? 0) + (right?.bottom ?? 0)) / 2, 0.75, 0.06, "centre of the lower row");
});

test("audio.workspace.invalid", async ({ app }) => {
	await importEach(app, "tone.wav");
	await choose(app, "File", "Import", "Audio");
	await chooseFiles(app, ["notes.txt"]);
	await expect.poll(() => alertText(app)).toContain("notes.txt");
	await expectTracks(app, ["tone"]);
});
