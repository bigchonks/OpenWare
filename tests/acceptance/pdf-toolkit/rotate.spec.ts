import type { Locator } from "@playwright/test";
import { expect, test } from "@suite/e2e";
import { chooseFile, openFeature, savedPdf } from "./support.ts";

const REGION = "Rotate pages";

function pageBox(panel: Locator, number: number): Locator {
	return panel.getByRole("checkbox", { name: `Page ${number}`, exact: true });
}

async function rotated(panel: Locator, checked: number[]): Promise<void> {
	for (const number of [1, 2, 3]) await pageBox(panel, number).setChecked(checked.includes(number));
	await panel
		.getByRole("combobox", { name: "Angle", exact: true })
		.selectOption({ label: "90 degrees clockwise" });
}

test("pdf.rotate.all", async ({ page }) => {
	const panel = await openFeature(page, REGION);
	await chooseFile(page, panel, "Choose PDF to rotate", "alpha.pdf");
	await rotated(panel, [1, 2, 3]);
	const saved = await savedPdf(page, panel, "Rotate and save");
	expect(saved.pages.map((pdfPage) => pdfPage.rotation)).toEqual([90, 90, 90]);
});

test("pdf.rotate.one", async ({ page }) => {
	const panel = await openFeature(page, REGION);
	await chooseFile(page, panel, "Choose PDF to rotate", "alpha.pdf");
	await rotated(panel, [2]);
	const saved = await savedPdf(page, panel, "Rotate and save");
	expect(saved.pages.map((pdfPage) => pdfPage.rotation)).toEqual([0, 90, 0]);
});
