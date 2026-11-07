import { expect, test } from "@suite/e2e";
import { pdfSummary, zipEntries } from "@suite/e2e/documents";
import {
	alpha,
	button,
	chooseFile,
	countDownloads,
	downloadAfter,
	openFeature,
	savedPdf,
	texts,
} from "./support.ts";

const REGION = "Extract pages";

test("pdf.split.ranges", async ({ page }) => {
	const panel = await openFeature(page, REGION);
	await chooseFile(page, panel, "Choose PDF to split", "alpha.pdf");
	await panel.getByRole("textbox", { name: "Pages to extract", exact: true }).fill("1,3");
	expect(texts(await savedPdf(page, panel, "Extract"))).toEqual(alpha(1, 3));
});

test("pdf.split.every-page", async ({ page }) => {
	const panel = await openFeature(page, REGION);
	await chooseFile(page, panel, "Choose PDF to split", "alpha.pdf");
	const zip = await downloadAfter(page, () => button(panel, "Split every page").click());
	const entries = zipEntries(zip).sort((a, b) => a.name.localeCompare(b.name));
	expect(entries.map((entry) => entry.name)).toEqual(["alpha-1.pdf", "alpha-2.pdf", "alpha-3.pdf"]);
	for (const [index, entry] of entries.entries()) {
		expect(texts(await pdfSummary(entry.bytes)), entry.name).toEqual(alpha(index + 1));
	}
});

test("pdf.split.invalid-range", async ({ page }) => {
	const panel = await openFeature(page, REGION);
	await chooseFile(page, panel, "Choose PDF to split", "alpha.pdf");
	const range = panel.getByRole("textbox", { name: "Pages to extract", exact: true });
	await range.fill("5");
	const downloads = countDownloads(page);
	await button(panel, "Extract").click();
	await expect(panel.getByRole("alert")).toContainText(/\b1\b.*\b3\b/);
	expect(downloads()).toBe(0);
	await range.fill("2");
	expect(texts(await savedPdf(page, panel, "Extract"))).toEqual(alpha(2));
});
