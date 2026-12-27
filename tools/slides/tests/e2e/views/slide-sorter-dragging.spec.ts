import { expect, fixtureFile, test } from "@openware/e2e";

test("drags slides to another place in the rows of the Slide Sorter", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Slide 1 of 3");
	await tool.getByRole("button", { name: "Slide Sorter", exact: true }).click();
	const options = tool.getByRole("listbox", { name: "Slide Sorter" }).getByRole("option");
	const last = options.nth(2);
	const box = await last.boundingBox();
	if (box === null) throw new Error("The last slide does not show");
	await options.first().dragTo(last, { targetPosition: { x: box.width - 5, y: box.height / 2 } });
	await expect(options.nth(2)).toHaveAccessibleName("Quarterly review");
	await expect(options.first()).toHaveAccessibleName("Agenda");
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Slide 3 of 3");
});
