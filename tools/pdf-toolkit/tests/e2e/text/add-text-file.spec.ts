import { expect, fixtureFile, test } from "@openware/e2e";

test("adds a text file as a page and rejects a file that is not text", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("pdf-toolkit");
	const options = tool.getByRole("listbox", { name: "Pages" }).getByRole("option");
	const addText = async (name: string) => {
		const chooser = page.waitForEvent("filechooser");
		await tool.getByRole("button", { name: "File" }).click();
		await tool.getByRole("menuitem", { name: "Add text file" }).click();
		await (await chooser).setFiles(fixtureFile("pdf-toolkit", name));
	};

	await addText("photo.png");
	await expect(tool.getByRole("alert")).toContainText("photo.png");
	await expect(options).toHaveCount(0);

	await addText("notes.txt");
	await expect(options).toHaveCount(1);
	await expect(options.first()).toHaveAccessibleName(/notes\.txt page 1/);
});
