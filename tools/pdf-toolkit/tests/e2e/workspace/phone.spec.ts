import { expect, fixtureFile, test } from "@openware/e2e";

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true });

/** Longer than a finger rests before the long press counts. */
const LONG_PRESS_MS = 800;

test("picks and moves pages with a finger", async ({ page, openTool }) => {
	const tool = await openTool("pdf-toolkit");
	const options = tool.getByRole("listbox", { name: "Pages" }).getByRole("option");
	const tile = (n: number) => tool.getByRole("option", { name: `alpha.pdf page ${n}` });

	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Menu", exact: true }).tap();
	await tool.getByRole("button", { name: "File", exact: true }).tap();
	await tool.getByRole("menuitem", { name: "Open PDF" }).tap();
	await (await chooser).setFiles(fixtureFile("pdf-toolkit", "alpha.pdf"));
	await expect(options).toHaveCount(3);
	await expect(tool.getByRole("button", { name: "File", exact: true })).toBeHidden();

	const several = tool.getByRole("button", { name: "Select Several" });
	await several.tap();
	await expect(several).toHaveAttribute("aria-pressed", "true");
	await tile(1).tap();
	await tile(3).tap();
	await expect(tile(1)).toHaveAttribute("aria-selected", "true");
	await expect(tile(2)).toHaveAttribute("aria-selected", "false");
	await expect(tile(3)).toHaveAttribute("aria-selected", "true");
	await tile(1).tap();
	await tile(3).tap();
	await expect(tile(3)).toHaveAttribute("aria-selected", "false");

	const target = await tile(1).evaluate((element) => {
		const { left, top, width, height } = element.getBoundingClientRect();
		return { clientX: left + width * 0.2, clientY: top + height / 2 };
	});
	const finger = { bubbles: true, pointerType: "touch", isPrimary: true, pointerId: 9 };
	await tile(2).dispatchEvent("pointerdown", { ...finger, clientX: 300, clientY: 300 });
	await page.waitForTimeout(LONG_PRESS_MS);
	await tile(2).dispatchEvent("pointermove", { ...finger, ...target });
	await tile(2).dispatchEvent("pointerup", { ...finger, ...target });
	await expect(options.first()).toHaveAccessibleName("alpha.pdf page 2");
});
