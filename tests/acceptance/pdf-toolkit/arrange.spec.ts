import { expect, test } from "@openware/e2e";
import type { Locator } from "@playwright/test";
import {
	alpha,
	alphaTiles,
	expectPages,
	openPdf,
	pageTile,
	savePdf,
	selectPages,
	texts,
} from "./support.ts";

/** Drags `source` onto the left or right half of `target`. */
async function dragOnto(source: Locator, target: Locator, half: "left" | "right"): Promise<void> {
	const box = await target.boundingBox();
	if (box === null) throw new Error("the target page is not visible");
	const x = half === "left" ? box.width * 0.15 : box.width * 0.85;
	await source.dragTo(target, { targetPosition: { x, y: box.height / 2 } });
}

test("pdf.arrange.drag", async ({ page }) => {
	const tool = await openPdf(page);
	await dragOnto(pageTile(tool, "alpha.pdf page 3"), pageTile(tool, "alpha.pdf page 1"), "left");
	await expectPages(tool, alphaTiles(3, 1, 2));
	expect(texts(await savePdf(page, tool))).toEqual(alpha(3, 1, 2));
});

test("pdf.arrange.selection", async ({ page }) => {
	const tool = await openPdf(page);
	await selectPages(tool, alphaTiles(1, 2));
	await dragOnto(pageTile(tool, "alpha.pdf page 1"), pageTile(tool, "alpha.pdf page 3"), "right");
	await expectPages(tool, alphaTiles(3, 1, 2));
	expect(texts(await savePdf(page, tool))).toEqual(alpha(3, 1, 2));
});

test("pdf.arrange.keyboard", async ({ page }) => {
	const tool = await openPdf(page);
	const first = pageTile(tool, "alpha.pdf page 1");
	await first.focus();
	await page.keyboard.press("Alt+ArrowRight");
	await page.keyboard.press("Alt+ArrowRight");
	await expectPages(tool, alphaTiles(2, 3, 1));
	await expect(first).toBeFocused();
	expect(texts(await savePdf(page, tool))).toEqual(alpha(2, 3, 1));
});
