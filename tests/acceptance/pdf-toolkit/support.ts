import type { Locator, Page } from "@playwright/test";
import { expect, fixtureFile, openTool } from "@suite/e2e";
import {
	downloadBytes,
	type PdfPageSummary,
	type PdfSummary,
	pdfSummary,
} from "@suite/e2e/documents";

const PROJECT = "pdf-toolkit";
// Longer than the 10 second action timeout, so a missing control fails on its click, whose error
// names the control, before the wait for the file chooser or download gives up.
const EVENT_WAIT = { timeout: 30_000 };

/** Opens the PDF toolkit and returns a feature's panel: the region named by its heading. */
export async function openFeature(page: Page, region: string): Promise<Locator> {
	const tool = await openTool(page, PROJECT);
	const panel = tool.getByRole("region", { name: region, exact: true });
	await expect(panel).toBeVisible();
	return panel;
}

export function button(panel: Locator, name: string): Locator {
	return panel.getByRole("button", { name, exact: true });
}

/** Clicks `control` and answers the file chooser it opens with files from product/fixtures. */
export async function chooseFiles(page: Page, control: Locator, names: string[]): Promise<void> {
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser", EVENT_WAIT),
		control.click(),
	]);
	await chooser.setFiles(names.map((name) => fixtureFile(PROJECT, name)));
}

/** Chooses one file with the panel's button and waits until the panel shows its name. */
export async function chooseFile(page: Page, panel: Locator, control: string, name: string) {
	await chooseFiles(page, button(panel, control), [name]);
	await expect(panel).toContainText(name);
}

/** Runs `action` and returns the bytes of the file it downloads. */
export async function downloadAfter(page: Page, action: () => Promise<void>): Promise<Uint8Array> {
	const [download] = await Promise.all([page.waitForEvent("download", EVENT_WAIT), action()]);
	return downloadBytes(download);
}

/** Clicks the panel's button and reads the PDF it downloads. */
export async function savedPdf(page: Page, panel: Locator, control: string): Promise<PdfSummary> {
	return pdfSummary(await downloadAfter(page, () => button(panel, control).click()));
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
