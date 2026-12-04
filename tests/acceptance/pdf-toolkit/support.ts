import { expect, fixtureFile, openTool } from "@openware/e2e";
import {
	downloadBytes,
	type PdfPageSummary,
	type PdfSummary,
	pdfSummary,
} from "@openware/e2e/documents";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const PROJECT = "pdf-toolkit";
// Longer than the 10 second action timeout, so a missing control fails on its click, whose error
// names the control, before the wait for the file chooser or download gives up.
const EVENT_WAIT = { timeout: 30_000 };

export type Tool = FrameLocator;

/** Opens the PDF toolkit with no document. */
export async function openToolkit(page: Page): Promise<Tool> {
	return openTool(page, PROJECT);
}

export function button(scope: Tool | Locator, name: string): Locator {
	return scope.getByRole("button", { name, exact: true });
}

/** Opens the toolbar menu `menu` and returns its item `item`, without choosing it. */
export async function menuItem(tool: Tool, menu: string, item: string): Promise<Locator> {
	await button(tool, menu).click();
	return tool.getByRole("menuitem", { name: item, exact: true });
}

/** Chooses `item` from the toolbar menu `menu`. */
export async function choose(tool: Tool, menu: string, item: string): Promise<void> {
	await (await menuItem(tool, menu, item)).click();
}

/** Clicks `control` and answers the file chooser it opens with files from product/fixtures. */
export async function chooseFiles(page: Page, control: Locator, names: string[]): Promise<void> {
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser", EVENT_WAIT),
		control.click(),
	]);
	await chooser.setFiles(names.map((name) => fixtureFile(PROJECT, name)));
}

/** The status that names the open document and its page count. */
export function documentStatus(tool: Tool): Locator {
	return tool.getByRole("status", { name: "Document", exact: true });
}

/** Chooses `names` in the file chooser that the File menu item `item` opens. */
export async function addFromMenu(
	page: Page,
	tool: Tool,
	item: string,
	names: string[],
): Promise<void> {
	await chooseFiles(page, await menuItem(tool, "File", item), names);
}

/** Opens the PDF toolkit with `name` open from the File menu. */
export async function openPdf(page: Page, name = "alpha.pdf"): Promise<Tool> {
	const tool = await openToolkit(page);
	await addFromMenu(page, tool, "Open PDF", [name]);
	await expect(documentStatus(tool)).toContainText(name);
	return tool;
}

export function pages(tool: Tool): Locator {
	return tool.getByRole("listbox", { name: "Pages", exact: true });
}

export function pageTile(tool: Tool, name: string): Locator {
	return pages(tool).getByRole("option", { name, exact: true });
}

/** Expects the Pages list to name exactly `names`, in order. */
export async function expectPages(tool: Tool, names: string[]): Promise<void> {
	const options = pages(tool).getByRole("option");
	await expect(options).toHaveCount(names.length);
	for (const [index, name] of names.entries()) {
		await expect(options.nth(index)).toHaveAccessibleName(name);
	}
}

/** The page names of alpha.pdf's pages, in the order given. */
export function alphaTiles(...numbers: number[]): string[] {
	return numbers.map((number) => `alpha.pdf page ${number}`);
}

/** Clicks the first page, then adds each other page with Control (Command on macOS) and a click. */
export async function selectPages(tool: Tool, names: string[]): Promise<void> {
	const [first, ...others] = names;
	if (first === undefined) return;
	await pageTile(tool, first).click();
	for (const name of others) await pageTile(tool, name).click({ modifiers: ["ControlOrMeta"] });
}

export async function expectSelected(tool: Tool, name: string, selected: boolean): Promise<void> {
	await expect(pageTile(tool, name)).toHaveAttribute("aria-selected", String(selected));
}

/** Runs `action` and returns the bytes of the file it downloads. */
export async function downloadAfter(page: Page, action: () => Promise<void>): Promise<Uint8Array> {
	const [download] = await Promise.all([page.waitForEvent("download", EVENT_WAIT), action()]);
	return downloadBytes(download);
}

/** Saves the document with Save PDF and reads the PDF it downloads. */
export async function savePdf(page: Page, tool: Tool): Promise<PdfSummary> {
	return pdfSummary(await downloadAfter(page, () => button(tool, "Save PDF").click()));
}

/** Counts downloads from now on, so a test can show that nothing downloaded. */
export function countDownloads(page: Page): () => number {
	let count = 0;
	page.on("download", () => {
		count++;
	});
	return () => count;
}

export function texts(summary: PdfSummary): string[] {
	return summary.pages.map((pdfPage) => pdfPage.text);
}

/** The text on each page of alpha.pdf, the file most criteria start from. */
export function alpha(...numbers: number[]): string[] {
	return numbers.map((number) => `Alpha page ${number}`);
}

/** The page's width and height as it shows, counting its rotation. */
export function shownSize(pdfPage: PdfPageSummary): { width: number; height: number } {
	const { width, height, rotation } = pdfPage;
	return rotation % 180 === 0 ? { width, height } : { width: height, height: width };
}
