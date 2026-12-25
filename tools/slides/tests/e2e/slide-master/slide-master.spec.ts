import { expect, expectAccessible, test } from "@openware/e2e";

test("shows the slide masters and their layouts until the view is closed", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	const status = tool.getByRole("status", { name: "Status" });
	await expect(status).toHaveText("Slide 1 of 1");
	await tool.getByRole("button", { name: "View", exact: true }).click();
	await tool.getByRole("menuitemradio", { name: "Slide Master" }).click();
	await expect(status).toHaveText("Slide Master");
	const options = tool.getByRole("listbox", { name: "Slides" }).getByRole("option");
	await expect(options).toHaveCount(12);
	await expect(options.nth(0)).toHaveAccessibleName("Openware Slide Master");
	await expect(options.nth(1)).toHaveAccessibleName("Title Slide Layout");
	await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");

	await expectAccessible(page);

	await options.nth(1).click();
	await page.keyboard.press("ArrowDown");
	await expect(options.nth(2)).toBeFocused();
	await expect(options.nth(2)).toHaveAttribute("aria-selected", "true");

	await tool.getByRole("button", { name: "File", exact: true }).click();
	await expect(tool.getByRole("menuitem", { name: "Print", exact: true })).toBeDisabled();
	await page.keyboard.press("Escape");
	await tool.getByRole("button", { name: "Slide Master", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Close Master View" }).click();
	await expect(status).toHaveText("Slide 1 of 1");
});
