import {
	type App,
	button,
	choose,
	chooseFromTrackMenu,
	dialog,
	expect,
	expectTracks,
	importEach,
	input,
	menuItem,
	settle,
	test,
	track,
	trackArea,
	trackButton,
} from "./support.ts";

/** Expects a track's name button to read as pressed while the track is selected, and not otherwise. */
async function expectSelected(app: App, name: string, selected: boolean): Promise<void> {
	await expect.poll(() => trackButton(app, name, name).isPressed()).toBe(selected);
}

/** Expects a track's Track menu to offer Swap Stereo Channels, which belongs to stereo tracks. */
async function expectStereo(app: App, name: string): Promise<void> {
	await trackButton(app, name, "Track menu").click();
	await menuItem(app, "Swap Stereo Channels").waitFor("visible");
	await input.press("Escape");
	await settle();
}

test("audio.tracks.add", async ({ app }) => {
	await choose(app, "Tracks", "Add New", "Mono Track");
	await choose(app, "Tracks", "Add New", "Mono Track");
	await expectTracks(app, ["Audio 1", "Audio 2"]);
	await expectSelected(app, "Audio 1", false);
	await expectSelected(app, "Audio 2", true);
});

test("audio.tracks.rename", async ({ app }) => {
	await importEach(app, "tone.wav");
	await chooseFromTrackMenu(app, "tone", ["Rename Track"]);
	const window = dialog(app, "Set Track Name");
	await window.waitFor("visible");
	await window.getByRole("textbox", { name: "Track name" }).fill("Lead", "");
	await button(window, "OK").click();
	await window.waitFor("hidden");
	await expectTracks(app, ["Lead"]);
	await expect.poll(() => trackButton(app, "Lead", "Lead").isVisible()).toBe(true);
});

test("audio.tracks.move", async ({ app }) => {
	await importEach(app, "tone.wav", "stereo.wav", "gap.wav");
	await chooseFromTrackMenu(app, "gap", ["Move Track to Top"]);
	await expectTracks(app, ["gap", "tone", "stereo"]);
	await chooseFromTrackMenu(app, "gap", ["Move Track Down"]);
	await expectTracks(app, ["tone", "gap", "stereo"]);
});

test("audio.tracks.drag", async ({ app }) => {
	await importEach(app, "tone.wav", "stereo.wav", "gap.wav");
	const handle = await trackButton(app, "gap", "gap").boundingBox();
	const tone = await track(app, "tone").boundingBox();
	const from = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
	await input.drag(from, { x: from.x, y: tone.y + 2 });
	await expectTracks(app, ["gap", "tone", "stereo"]);
});

test("audio.tracks.remove", async ({ app }) => {
	await importEach(app, "tone.wav", "stereo.wav", "gap.wav");
	await trackButton(app, "tone", "tone").click();
	await trackButton(app, "gap", "gap").click({ modifiers: ["ControlOrMeta"] });
	await expectSelected(app, "tone", true);
	await expectSelected(app, "gap", true);
	await choose(app, "Tracks", "Remove Tracks");
	await expectTracks(app, ["stereo"]);
	await trackButton(app, "stereo", "Delete track").click();
	await expectTracks(app, []);
	await expect.poll(() => button(app, "Import audio").isVisible()).toBe(true);
});

test("audio.tracks.empty-area", async ({ app }) => {
	await importEach(app, "tone.wav");
	const area = await trackArea(app).boundingBox();
	const last = await track(app, "tone").boundingBox();
	const below = (last.y + last.height + area.y + area.height) / 2;
	await input.click({ x: area.x + area.width / 2, y: below }, { button: "right" });
	await menuItem(app, "Add Stereo Track").click();
	await expectTracks(app, ["tone", "Audio 1"]);
	await expectStereo(app, "Audio 1");
});
