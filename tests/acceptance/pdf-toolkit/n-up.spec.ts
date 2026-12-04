import { expect, test } from "@openware/e2e";
import { pdfSummary } from "@openware/e2e/documents";
import { button, choose, downloadAfter, openPdf, shownSize } from "./support.ts";

test("pdf.n-up.two", async ({ page }) => {
	const tool = await openPdf(page);
	await choose(tool, "File", "Save pages per sheet");
	const dialog = tool.getByRole("dialog", { name: "Pages per sheet", exact: true });
	await dialog
		.getByRole("combobox", { name: "Pages per sheet", exact: true })
		.selectOption({ label: "2" });
	const saved = await pdfSummary(await downloadAfter(page, () => button(dialog, "Save").click()));
	expect(saved.pages).toHaveLength(2);
	for (const sheet of saved.pages.map(shownSize)) expect(sheet.width).toBeGreaterThan(sheet.height);
	const [first, second] = saved.pages.map((sheet) => sheet.text);
	expect(first).toContain("Alpha page 1");
	expect(first).toContain("Alpha page 2");
	expect(first).not.toContain("Alpha page 3");
	expect(second).toContain("Alpha page 3");
	expect(second).not.toMatch(/Alpha page [12]\b/);
});
