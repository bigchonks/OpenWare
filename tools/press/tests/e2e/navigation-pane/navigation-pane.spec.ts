import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document", exact: true });
const pane = (tool: FrameLocator) => tool.getByRole("region", { name: "Navigation" });
const tree = (tool: FrameLocator) => pane(tool).getByRole("tree", { name: "Headings" });
const heading = (tool: FrameLocator, name: string) =>
	tree(tool).getByRole("treeitem", { name, exact: true });
const status = (tool: FrameLocator) => tool.getByRole("status", { name: "Status" });

async function openFixture(page: Page, tool: FrameLocator, name: string): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	const chooser = page.waitForEvent("filechooser");
	await page.keyboard.press("ControlOrMeta+o");
	await (await chooser).setFiles(fixtureFile("press", name));
	await expect(tool.getByText(name, { exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
}

async function openPane(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "View", exact: true }).click();
	await tool.getByRole("menuitemcheckbox", { name: "Navigation Pane" }).click();
	await expect(pane(tool)).toBeVisible();
}

test("lists the headings, goes to them and collapses them", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openPane(tool);
	await expect(pane(tool)).toContainText("Create an interactive outline of your document.");
	await expect(pages(tool)).toBeFocused();
	await openFixture(page, tool, "report.docx");
	await expect(tree(tool).getByRole("treeitem")).toHaveText([
		"Introduction",
		"Background",
		"Results",
	]);
	await heading(tool, "Background").click();
	await expect(heading(tool, "Background")).toHaveAttribute("aria-selected", "true");
	await expectAccessible(page);

	await tree(tool).focus();
	await page.keyboard.press("ArrowLeft");
	await expect(heading(tool, "Introduction")).toHaveAttribute("aria-selected", "true");
	await page.keyboard.press("ArrowLeft");
	await expect(heading(tool, "Introduction")).toHaveAttribute("aria-expanded", "false");
	await expect(heading(tool, "Background")).toHaveCount(0);
	await page.keyboard.press("ArrowRight");
	await expect(heading(tool, "Background")).toBeVisible();
	await page.keyboard.press("End");
	await expect(heading(tool, "Results")).toHaveAttribute("aria-selected", "true");
	await page.keyboard.press("Enter");
	await expect(pages(tool)).toBeFocused();

	await pane(tool).getByRole("button", { name: "Close" }).click();
	await expect(pane(tool)).toHaveCount(0);
	await expect(pages(tool)).toBeFocused();
});

test("drags a heading above another, which Escape and Undo take back", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openFixture(page, tool, "report.docx");
	await openPane(tool);
	const items = tree(tool).getByRole("treeitem");
	const from = await heading(tool, "Results").boundingBox();
	const to = await heading(tool, "Introduction").boundingBox();
	if (from === null || to === null) throw new Error("The headings are not shown");
	const dragUp = async () => {
		await page.mouse.move(from.x + 40, from.y + from.height / 2);
		await page.mouse.down();
		await page.mouse.move(to.x + 40, to.y + 3, { steps: 4 });
	};
	await dragUp();
	await page.keyboard.press("Escape");
	await page.mouse.up();
	await expect(items).toHaveText(["Introduction", "Background", "Results"]);
	await dragUp();
	await page.mouse.up();
	await expect(items).toHaveText(["Results", "Introduction", "Background"]);
	await expect(heading(tool, "Results")).toHaveAttribute("aria-selected", "true");
	await page.keyboard.press("ControlOrMeta+z");
	await expect(items).toHaveText(["Introduction", "Background", "Results"]);
});

test("changes headings from the menu of a right-click", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFixture(page, tool, "report.docx");
	await openPane(tool);
	const choose = async (name: string, item: string) => {
		await heading(tool, name).click({ button: "right" });
		await tool.getByRole("menuitem", { name: item, exact: true }).click();
	};
	await choose("Introduction", "Demote");
	await expect(heading(tool, "Introduction")).toHaveAttribute("aria-level", "2");
	await expect(heading(tool, "Background")).toHaveAttribute("aria-level", "3");
	await choose("Introduction", "New Subheading");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Scope");
	await expect(heading(tool, "Scope")).toHaveAttribute("aria-level", "3");
	await choose("Results", "Delete");
	await expect(heading(tool, "Results")).toHaveCount(0);
	await choose("Introduction", "Collapse All");
	await expect(tree(tool).getByRole("treeitem")).toHaveCount(1);
});

test("shows a picture of each page and goes to it", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFixture(page, tool, "long.docx");
	await openPane(tool);
	await pane(tool).getByRole("tab", { name: "Pages" }).click();
	const list = pane(tool).getByRole("listbox", { name: "Pages" });
	await expect(list.getByRole("option")).toHaveCount(5);
	await list.getByRole("option", { name: "3", exact: true }).click();
	await expect(status(tool)).toHaveText("Page 3 of 5");
	await list.focus();
	await page.keyboard.press("ArrowDown");
	await expect(status(tool)).toHaveText("Page 4 of 5");
	await expectAccessible(page);
});
