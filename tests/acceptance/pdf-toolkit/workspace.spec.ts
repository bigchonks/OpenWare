import { expect, test } from "@openware/e2e";
import {
	addFromMenu,
	alpha,
	alphaTiles,
	button,
	chooseFiles,
	documentStatus,
	expectPages,
	expectSelected,
	openPdf,
	openToolkit,
	pageTile,
	savePdf,
	texts,
} from "./support.ts";

test("pdf.workspace.open", async ({ page }) => {
	const tool = await openToolkit(page);
	await addFromMenu(page, tool, "Open PDF", ["alpha.pdf"]);
	await expectPages(tool, alphaTiles(1, 2, 3));
	for (const name of alphaTiles(1, 2, 3)) await expectSelected(tool, name, false);
	await expect(documentStatus(tool)).toHaveText(/alpha\.pdf, 3 pages/);
});

test("pdf.workspace.start", async ({ page }) => {
	const tool = await openToolkit(page);
	await chooseFiles(page, button(tool, "Open PDF"), ["gamma.pdf"]);
	await expectPages(tool, ["gamma.pdf page 1"]);
	await expect(documentStatus(tool)).toHaveText(/gamma\.pdf, 1 page\b/);
});

test("pdf.workspace.save", async ({ page }) => {
	const tool = await openPdf(page);
	expect(texts(await savePdf(page, tool))).toEqual(alpha(1, 2, 3));
});

test("pdf.workspace.select", async ({ page }) => {
	const tool = await openPdf(page);
	await pageTile(tool, "alpha.pdf page 1").click();
	await pageTile(tool, "alpha.pdf page 3").click({ modifiers: ["Shift"] });
	await pageTile(tool, "alpha.pdf page 2").click({ modifiers: ["ControlOrMeta"] });
	await expectSelected(tool, "alpha.pdf page 1", true);
	await expectSelected(tool, "alpha.pdf page 2", false);
	await expectSelected(tool, "alpha.pdf page 3", true);
});

test("pdf.workspace.select-all", async ({ page }) => {
	const tool = await openPdf(page);
	await pageTile(tool, "alpha.pdf page 1").click();
	await page.keyboard.press("ControlOrMeta+a");
	for (const name of alphaTiles(1, 2, 3)) await expectSelected(tool, name, true);
});

test("pdf.workspace.invalid", async ({ page }) => {
	const tool = await openPdf(page);
	await addFromMenu(page, tool, "Open PDF", ["notes.txt"]);
	await expect(tool.getByRole("alert")).toContainText("notes.txt");
	await expectPages(tool, alphaTiles(1, 2, 3));
	await expect(documentStatus(tool)).toHaveText(/alpha\.pdf, 3 pages/);
});
