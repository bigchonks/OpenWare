import { expect, test } from "@openware/e2e";
import { button, choose, openPdf, savePdf, type Tool, texts } from "./support.ts";

async function openDialog(tool: Tool) {
	await choose(tool, "Document", "Add watermark");
	const dialog = tool.getByRole("dialog", { name: "Add watermark", exact: true });
	await expect(dialog).toBeVisible();
	return dialog;
}

test("pdf.watermark.text", async ({ page }) => {
	const tool = await openPdf(page);
	const dialog = await openDialog(tool);
	await dialog.getByRole("textbox", { name: "Watermark text", exact: true }).fill("DRAFT");
	await button(dialog, "Apply").click();
	await expect(dialog).toBeHidden();
	const pages = texts(await savePdf(page, tool));
	expect(pages).toHaveLength(3);
	for (const [index, text] of pages.entries()) {
		expect(text).toContain("DRAFT");
		expect(text).toContain(`Alpha page ${index + 1}`);
	}
});

test("pdf.watermark.empty", async ({ page }) => {
	const tool = await openPdf(page);
	const dialog = await openDialog(tool);
	await button(dialog, "Apply").click();
	await expect(dialog.getByRole("alert")).toContainText(/text/i);
	await expect(dialog).toBeVisible();
	await dialog.getByRole("textbox", { name: "Watermark text", exact: true }).fill("DRAFT");
	await button(dialog, "Apply").click();
	await expect(dialog).toBeHidden();
	const pages = texts(await savePdf(page, tool));
	expect(pages).toHaveLength(3);
	expect(pages.filter((text) => !text.includes("DRAFT"))).toEqual([]);
});
