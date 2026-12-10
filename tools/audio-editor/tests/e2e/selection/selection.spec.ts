import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

async function openWith(page: Page, ...names: string[]): Promise<FrameLocator> {
	const tool = await openTool(page, "audio-editor");
	for (const name of names) {
		await tool.getByRole("button", { name: "File", exact: true }).click();
		await tool.getByRole("menuitem", { name: "Import", exact: true }).click();
		const [chooser] = await Promise.all([
			page.waitForEvent("filechooser"),
			tool.getByRole("menuitem", { name: "Audio", exact: true }).click(),
		]);
		await chooser.setFiles(fixtureFile("audio-editor", name));
		await expect(track(tool, name.replace(".wav", ""))).toBeVisible();
	}
	return tool;
}

function track(tool: FrameLocator, name: string): Locator {
	return tool
		.getByRole("region", { name: "Track area", exact: true })
		.getByRole("group", { name, exact: true });
}

function trackName(tool: FrameLocator, name: string): Locator {
	return track(tool, name).getByRole("button", { name, exact: true });
}

function field(tool: FrameLocator, name: string): Locator {
	return tool
		.getByRole("toolbar", { name: "Selection", exact: true })
		.getByRole("textbox", { name, exact: true });
}

/** The page position of `seconds` on a track's waveform, which shows 0 to 1 s after importing tone.wav. */
async function at(tool: FrameLocator, name: string, seconds: number) {
	const box = await track(tool, name)
		.getByRole("region", { name: "Waveform", exact: true })
		.boundingBox();
	if (box === null) throw new Error("the waveform is not visible");
	return { x: box.x + box.width * seconds, y: box.y + box.height / 2 };
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps: 10 });
	await page.mouse.up();
}

test("a drag from one track to another selects their time and both tracks", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "gap.wav");
	await drag(page, await at(tool, "tone", 0.3), await at(tool, "gap", 0.6));
	await expect(trackName(tool, "tone")).toHaveAttribute("aria-pressed", "true");
	await expect(trackName(tool, "gap")).toHaveAttribute("aria-pressed", "true");
	await expect(field(tool, "Selection start")).toHaveValue(/^00:00:00\.(29\d|30\d)$/);
	await expect(field(tool, "Selection end")).toHaveValue(/^00:00:00\.(59\d|60\d)$/);
	await trackName(tool, "tone").click();
	await expect(trackName(tool, "gap")).toHaveAttribute("aria-pressed", "false");
	await trackName(tool, "gap").click({ modifiers: ["Shift"] });
	await expect(trackName(tool, "tone")).toHaveAttribute("aria-pressed", "true");
	await expect(trackName(tool, "gap")).toHaveAttribute("aria-pressed", "true");
});

test("Shift and a click extends the selection from its far end", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	const { x, y } = await at(tool, "tone", 0.4);
	await page.mouse.click(x, y);
	await expect(field(tool, "Selection end")).toHaveValue(/^00:00:00\.(39\d|40\d)$/);
	const later = await at(tool, "tone", 0.8);
	await page.keyboard.down("Shift");
	await page.mouse.click(later.x, later.y);
	await page.keyboard.up("Shift");
	await expect(field(tool, "Selection start")).toHaveValue(/^00:00:00\.(39\d|40\d)$/);
	await expect(field(tool, "Selection end")).toHaveValue(/^00:00:00\.(79\d|80\d)$/);
});

test("typed times set the selection, and the mode names the fields", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await field(tool, "Selection end").fill("2.5");
	await field(tool, "Selection end").press("Enter");
	await field(tool, "Selection start").fill("00:00:01.25");
	await field(tool, "Selection start").press("Enter");
	await expect(field(tool, "Selection start")).toHaveValue("00:00:01.250");
	await expect(field(tool, "Selection end")).toHaveValue("00:00:02.500");
	const toolbar = tool.getByRole("toolbar", { name: "Selection", exact: true });
	await toolbar.getByRole("combobox", { name: "Selection mode" }).selectOption("Length and Center");
	await expect(field(tool, "Selection length")).toHaveValue("00:00:01.250");
	await expect(field(tool, "Selection center")).toHaveValue("00:00:01.875");
	await field(tool, "Selection length").fill("0.5");
	await field(tool, "Selection length").press("Enter");
	await expect(field(tool, "Selection center")).toHaveValue("00:00:01.875");
	await toolbar.getByRole("combobox", { name: "Selection mode" }).selectOption("Start and End");
	await expect(field(tool, "Selection start")).toHaveValue("00:00:01.625");
	await expect(field(tool, "Selection end")).toHaveValue("00:00:02.125");
});

test("Ctrl+A and Select > All select everything, and Select > None no track", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "gap.wav");
	await tool.getByRole("status", { name: "Status", exact: true }).click();
	await page.keyboard.press("ControlOrMeta+a");
	await expect(trackName(tool, "tone")).toHaveAttribute("aria-pressed", "true");
	await expect(field(tool, "Selection end")).toHaveValue("00:00:03.000");
	await tool.getByRole("button", { name: "Select", exact: true }).click();
	await tool.getByRole("menuitem", { name: "None", exact: true }).click();
	await expect(trackName(tool, "tone")).toHaveAttribute("aria-pressed", "false");
	await expect(trackName(tool, "gap")).toHaveAttribute("aria-pressed", "false");
	await tool.getByRole("button", { name: "Select", exact: true }).click();
	await expect(tool.getByRole("menuitem", { name: "All", exact: true })).toContainText("Ctrl+A");
	await tool.getByRole("menuitem", { name: "All", exact: true }).click();
	await expect(trackName(tool, "gap")).toHaveAttribute("aria-pressed", "true");
	await expect(field(tool, "Selection start")).toHaveValue("00:00:00.000");
});
