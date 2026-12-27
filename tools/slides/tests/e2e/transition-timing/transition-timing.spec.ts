import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const timing = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Timing" });

/** A WAV file of a tenth of a second of silence. */
function silence(): Buffer {
	const samples = 800;
	const file = Buffer.alloc(44 + samples, 128);
	file.write("RIFF", 0);
	file.writeUInt32LE(36 + samples, 4);
	file.write("WAVEfmt ", 8);
	file.writeUInt32LE(16, 16);
	file.writeUInt16LE(1, 20);
	file.writeUInt16LE(1, 22);
	file.writeUInt32LE(8000, 24);
	file.writeUInt32LE(8000, 28);
	file.writeUInt16LE(1, 32);
	file.writeUInt16LE(8, 34);
	file.write("data", 36);
	file.writeUInt32LE(samples, 40);
	return file;
}

async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Slide 1 of 3");
}

async function openTiming(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Transitions", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Timing", exact: true }).click();
	await expect(timing(tool)).toBeVisible();
}

test("sets the duration, sound and advance of a transition in the Timing dialog", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const dialog = timing(tool);
	const duration = dialog.getByRole("spinbutton", { name: "Duration" });
	const sound = dialog.getByRole("combobox", { name: "Sound" });
	const loop = dialog.getByRole("checkbox", { name: "Loop until next sound" });
	const after = dialog.getByRole("checkbox", { name: "After" });
	const time = dialog.getByRole("spinbutton", { name: "After" });
	await openTiming(tool);
	await expect(duration).toBeDisabled();
	await expect(loop).toBeDisabled();
	await expect(dialog.getByRole("checkbox", { name: "On Mouse Click" })).toBeChecked();
	await expect(time).toHaveValue("00:00.00");
	await dialog.getByRole("button", { name: "Cancel" }).click();

	await tool.getByRole("button", { name: "Transitions", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Subtle", exact: true }).click();
	await tool.getByRole("menuitemradio", { name: "Fade", exact: true }).click();
	await openTiming(tool);
	await expect(duration).toHaveValue("0.7");
	await duration.fill("60");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog.getByRole("alert")).toContainText("Duration");
	await duration.fill("2.5");
	await sound.selectOption("Applause");
	await loop.check();
	await time.press("ArrowUp");
	await expect(after).toBeChecked();
	await time.fill("1:02.5");
	await time.press("Enter");
	await expect(dialog).toBeHidden();

	await openTiming(tool);
	await expect(duration).toHaveValue("2.5");
	await expect(sound).toHaveValue("Applause");
	await expect(loop).toBeChecked();
	await expect(time).toHaveValue("01:02.50");
	await after.uncheck();
	await expect(time).toHaveValue("00:00.00");
	// What tells no time counts as none once the focus leaves, as the field then shows.
	await time.fill("soon");
	await time.blur();
	await expect(time).toHaveValue("00:00.00");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
});

test("takes a WAV file as the sound with Other Sound", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const sound = timing(tool).getByRole("combobox", { name: "Sound" });
	await openTiming(tool);
	const chooser = page.waitForEvent("filechooser");
	await sound.selectOption({ label: "Other Sound" });
	await (await chooser).setFiles({
		name: "ding.wav",
		mimeType: "audio/wav",
		buffer: silence(),
	});
	await expect(sound.locator("option:checked")).toHaveText("ding.wav");
	await timing(tool).getByRole("button", { name: "OK" }).click();
	await expect(timing(tool)).toBeHidden();
	await openTiming(tool);
	await expect(sound.locator("option:checked")).toHaveText("ding");
});

test("goes on by itself in the show after the time of the slide", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await openTiming(tool);
	await timing(tool).getByRole("checkbox", { name: "On Mouse Click" }).uncheck();
	await timing(tool).getByRole("spinbutton", { name: "After" }).fill("1");
	await timing(tool).getByRole("button", { name: "OK" }).click();
	await page.keyboard.press("F5");
	const show = tool.getByRole("region", { name: "Slide Show" });
	await expect(show).toBeFocused();
	await show.click();
	await expect(show).not.toContainText("Agenda");
	await expect(show).toContainText("Agenda");
});
