import { expect, fixtureFile, openTool, test } from "@openware/e2e";

test("Transport > Cursor to > Project End and Project Start stop at the project's ends", async ({
	page,
}) => {
	const tool = await openTool(page, "audio-editor");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Import", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Audio", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("audio-editor", "gap.wav"));
	const start = tool.getByRole("textbox", { name: "Selection start", exact: true });
	const end = tool.getByRole("textbox", { name: "Selection end", exact: true });
	for (const [item, time] of [
		["Project End", "00:00:03.000"],
		["Project Start", "00:00:00.000"],
	] as const) {
		await tool.getByRole("button", { name: "Transport", exact: true }).click();
		await tool.getByRole("menuitem", { name: "Cursor to", exact: true }).click();
		await tool.getByRole("menuitem", { name: item, exact: true }).click();
		await expect(start).toHaveValue(time);
		await expect(end).toHaveValue(time);
	}
});
