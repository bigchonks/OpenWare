import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

/** Opens the editor with gap.wav, three seconds long, imported. */
async function openWithGap(page: Page): Promise<FrameLocator> {
	const tool = await openTool(page, "audio-editor");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Import", exact: true }).click();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		tool.getByRole("menuitem", { name: "Audio", exact: true }).click(),
	]);
	await chooser.setFiles(fixtureFile("audio-editor", "gap.wav"));
	await expect(tool.getByRole("group", { name: "gap", exact: true })).toHaveCount(1);
	return tool;
}

const status = (tool: FrameLocator) => tool.getByRole("status", { name: "Status", exact: true });
const position = (tool: FrameLocator) =>
	tool.getByRole("status", { name: "Audio position", exact: true });
const field = (tool: FrameLocator, name: string) =>
	tool.getByRole("textbox", { name, exact: true });

/** Presses keys with the focus in the tool and outside any control. */
async function press(page: Page, tool: FrameLocator, ...keys: string[]): Promise<void> {
	await status(tool).click();
	for (const key of keys) await page.keyboard.press(key);
}

test("the Transport toolbar plays, pauses, resumes and stops, and Stop leaves the cursor where playback started", async ({
	page,
}) => {
	const tool = await openWithGap(page);
	const transport = tool.getByRole("toolbar", { name: "Transport", exact: true });
	await expect(transport.getByRole("button", { name: "Stop", exact: true })).toBeDisabled();
	await transport.getByRole("button", { name: "Play", exact: true }).click();
	await expect(status(tool)).toContainText("Playing.");
	await expect(position(tool)).not.toHaveText("00:00:00.000");
	await transport.getByRole("button", { name: "Pause", exact: true }).click();
	await expect(status(tool)).toContainText("Paused.");
	const paused = await position(tool).textContent();
	await page.waitForTimeout(300);
	await expect(position(tool)).toHaveText(paused ?? "");
	await transport.getByRole("button", { name: "Pause", exact: true }).click();
	await expect(status(tool)).toContainText("Playing.");
	await expect(position(tool)).not.toHaveText(paused ?? "");
	await transport.getByRole("button", { name: "Stop", exact: true }).click();
	await expect(status(tool)).toContainText("Stopped.");
	await expect(position(tool)).toHaveText("00:00:00.000");
});

test("Transport > Playing lists the play commands with their shortcuts, and X stops at the play head", async ({
	page,
}) => {
	const tool = await openWithGap(page);
	await tool.getByRole("button", { name: "Transport", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Playing", exact: true }).click();
	const playing = tool.getByRole("menu", { name: "Playing", exact: true });
	await expect(playing.getByRole("menuitem")).toHaveText([
		"Play/StopSpace",
		"Play/Stop and Set CursorX",
		"Play Once/StopShift+Space",
		"PauseP",
	]);
	await playing.getByRole("menuitem", { name: "Play/Stop", exact: true }).click();
	await expect(status(tool)).toContainText("Playing.");
	await page.waitForTimeout(500);
	await press(page, tool, "x");
	await expect(status(tool)).toContainText("Stopped.");
	const start = await field(tool, "Selection start").inputValue();
	expect(start > "00:00:00.300" && start < "00:00:01.500", `cursor at ${start}`).toBe(true);
	await expect(field(tool, "Selection end")).toHaveValue(start);
});

test("End and Home move the cursor to the project's ends, and Shift+End selects to the end", async ({
	page,
}) => {
	const tool = await openWithGap(page);
	await tool.getByRole("button", { name: "Skip to End", exact: true }).click();
	await expect(position(tool)).toHaveText("00:00:03.000");
	await press(page, tool, "Home");
	await expect(field(tool, "Selection start")).toHaveValue("00:00:00.000");
	await press(page, tool, "Shift+End");
	await expect(field(tool, "Selection start")).toHaveValue("00:00:00.000");
	await expect(field(tool, "Selection end")).toHaveValue("00:00:03.000");
});
