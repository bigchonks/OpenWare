import { expect, test } from "@suite/e2e";
import { chooseFile, openFeature, savedPdf, shownSize } from "./support.ts";

test("pdf.n-up.two", async ({ page }) => {
	const panel = await openFeature(page, "Combine pages");
	await chooseFile(page, panel, "Choose PDF to combine", "alpha.pdf");
	await panel
		.getByRole("combobox", { name: "Pages per sheet", exact: true })
		.selectOption({ label: "2" });
	const saved = await savedPdf(page, panel, "Combine and save");
	expect(saved.pages).toHaveLength(2);
	for (const sheet of saved.pages.map(shownSize)) expect(sheet.width).toBeGreaterThan(sheet.height);
	const [first, second] = saved.pages.map((sheet) => sheet.text);
	expect(first).toContain("Alpha page 1");
	expect(first).toContain("Alpha page 2");
	expect(first).not.toContain("Alpha page 3");
	expect(second).toContain("Alpha page 3");
	expect(second).not.toMatch(/Alpha page [12]\b/);
});
