import { expect, test } from "@suite/e2e";
import { chooseFile, openFeature, savedPdf, texts } from "./support.ts";

test("pdf.blank.insert", async ({ page }) => {
	const panel = await openFeature(page, "Insert blank pages");
	await chooseFile(page, panel, "Choose PDF to insert into", "alpha.pdf");
	await panel.getByRole("spinbutton", { name: "Insert after page", exact: true }).fill("1");
	const saved = await savedPdf(page, panel, "Insert and save");
	expect(texts(saved)).toEqual(["Alpha page 1", "", "Alpha page 2", "Alpha page 3"]);
	const [first, blank] = saved.pages;
	expect(blank?.marks).toBe(0);
	expect([blank?.width, blank?.height]).toEqual([first?.width, first?.height]);
});
