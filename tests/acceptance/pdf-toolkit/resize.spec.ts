import { expect, test } from "@openware/e2e";
import type { Page } from "@playwright/test";
import { button, choose, openPdf, savePdf, texts } from "./support.ts";

async function resized(page: Page, size: "A4" | "A5"): Promise<void> {
	const tool = await openPdf(page);
	await choose(tool, "Document", "Resize pages");
	const dialog = tool.getByRole("dialog", { name: "Resize pages", exact: true });
	await dialog
		.getByRole("combobox", { name: "Page size", exact: true })
		.selectOption({ label: size });
	await button(dialog, "Apply").click();
	await expect(dialog).toBeHidden();
	const saved = await savePdf(page, tool);
	const sizes = saved.pages.map((sheet) => [Math.round(sheet.width), Math.round(sheet.height)]);
	const expected = size === "A4" ? [595, 842] : [420, 595];
	expect(sizes).toEqual([expected, expected, expected]);
	texts(saved).forEach((text, index) => {
		expect(text).toContain(`Alpha page ${index + 1}`);
	});
}

test("pdf.resize.a4", async ({ page }) => {
	await resized(page, "A4");
});

test("pdf.resize.a5", async ({ page }) => {
	await resized(page, "A5");
});
