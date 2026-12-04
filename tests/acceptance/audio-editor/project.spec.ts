import { expect, test } from "@openware/e2e";
import { sameSamples } from "@openware/e2e/audio";
import { downloadBytes } from "@openware/e2e/documents";
import type { Page } from "@playwright/test";
import {
	button,
	choose,
	chooseFilesFromMenu,
	dialog,
	expectSpans,
	expectTracks,
	exportAudio,
	openEditor,
	openMenuPath,
	openWith,
	press,
	type SavedFile,
	selectTime,
	type Tool,
	trackNames,
} from "./support.ts";

const EVENT_WAIT = { timeout: 30_000 };

/** Saves with File > Save Project, accepting the suggested name if the tool asks for one. */
async function saveProject(page: Page, tool: Tool): Promise<SavedFile> {
	const download = page.waitForEvent("download", EVENT_WAIT);
	await choose(tool, "File", "Save Project");
	const naming = tool.getByRole("dialog").first();
	await Promise.race([download, naming.waitFor().catch(() => undefined)]);
	if (await naming.isVisible()) await page.keyboard.press("Enter");
	const saved = await download;
	return { name: saved.suggestedFilename(), bytes: await downloadBytes(saved) };
}

/** Opens a file the tool saved with File > Open. */
async function openSaved(page: Page, tool: Tool, file: SavedFile): Promise<void> {
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser", EVENT_WAIT),
		(await openMenuPath(tool, "File", "Open")).click(),
	]);
	await chooser.setFiles({
		name: file.name,
		mimeType: "application/octet-stream",
		buffer: Buffer.from(file.bytes),
	});
}

test("audio.project.round-trip", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "gap.wav");
	await selectTime(page, tool, { track: "tone", start: 0.25, end: 0.75 });
	await press(page, tool, "ControlOrMeta+k");
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	const before = await exportAudio(page, tool);
	const saved = await saveProject(page, tool);
	await choose(tool, "File", "New");
	const ask = dialog(tool, "Save changes?");
	await expect
		.poll(async () => (await ask.isVisible()) || (await trackNames(tool)).length === 0)
		.toBe(true);
	if (await ask.isVisible()) await button(ask, "No").click();
	await expectTracks(tool, []);
	await openSaved(page, tool, saved);
	await expectTracks(tool, ["tone", "gap"]);
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	await expectSpans(tool, "gap", ["gap, 0.000 to 3.000 s"]);
	const after = await exportAudio(page, tool);
	expect(after.sampleRate).toBe(before.sampleRate);
	expect(after.channels).toHaveLength(before.channels.length);
	before.channels.forEach((channel, i) => {
		expect(
			sameSamples(after.channels[i] ?? new Float32Array(), channel),
			`channel ${i} matches the export made before saving`,
		).toBe(true);
	});
});

test("audio.project.ask", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	const ask = dialog(tool, "Save changes?");
	await choose(tool, "File", "New");
	await expect(ask).toBeVisible();
	await button(ask, "Cancel").click();
	await expect(ask).toBeHidden();
	await expectTracks(tool, ["tone"]);
	await choose(tool, "File", "New");
	await expect(ask).toBeVisible();
	await button(ask, "No").click();
	await expectTracks(tool, []);
});

test("audio.project.open-audio", async ({ page }) => {
	const tool = await openEditor(page);
	await chooseFilesFromMenu(page, tool, ["tone.wav"], ["File", "Open"]);
	await expectTracks(tool, ["tone"]);
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"]);
});
