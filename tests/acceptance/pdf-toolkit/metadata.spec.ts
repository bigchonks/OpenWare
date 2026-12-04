import { expect, test } from "@openware/e2e";
import { openPdf, savePdf, type Tool } from "./support.ts";

function field(tool: Tool, name: string) {
	return tool
		.getByRole("region", { name: "Properties", exact: true })
		.getByRole("textbox", { name, exact: true });
}

test("pdf.metadata.view", async ({ page }) => {
	const tool = await openPdf(page);
	await expect(field(tool, "Title")).toHaveValue("Alpha");
	await expect(field(tool, "Author")).toHaveValue("Suite Fixtures");
});

test("pdf.metadata.edit", async ({ page }) => {
	const tool = await openPdf(page);
	await expect(field(tool, "Title")).toHaveValue("Alpha");
	await field(tool, "Title").fill("Quarterly report");
	const saved = await savePdf(page, tool);
	expect(saved.title).toBe("Quarterly report");
	expect(saved.pages).toHaveLength(3);
});
