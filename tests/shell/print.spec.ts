import { openTool, testFile } from "@openware/e2e";
import { expect, test } from "@playwright/test";

// A browser without a PDF viewer, as every browser under test then prints: pictures of the pages.
test("an app's document prints as the only thing on the page, at its own size", async ({
	page,
	browserName,
}) => {
	const problems: string[] = [];
	page.on("pageerror", (error) => problems.push(error.message));
	page.on("console", (message) => {
		if (message.text().includes("Content Security Policy")) problems.push(message.text());
	});
	await page.addInitScript(() => {
		Object.defineProperty(navigator, "pdfViewerEnabled", { value: false });
		if (window.top === window) window.print = () => document.body.setAttribute("data-printed", "");
	});
	const example = await openTool(page, "example");
	const chooser = page.waitForEvent("filechooser");
	await example.getByRole("button", { name: "Open files" }).click();
	await (await chooser).setFiles(testFile("wiki.txt", "Wikipedia", "text/plain"));
	await example.getByRole("button", { name: "Print report" }).click();
	await expect(page.locator("body[data-printed]")).toBeAttached();

	const sheet = page.locator(".print-pages img");
	await expect(sheet).toHaveCount(1);
	await expect(sheet).toBeHidden();
	expect(await sheet.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(2480);

	await page.emulateMedia({ media: "print" });
	await expect(sheet).toBeVisible();
	await expect(page.getByRole("banner")).toBeHidden();
	await expect(page.locator("iframe[data-tool]")).toBeHidden();
	if (browserName === "chromium") {
		const printed = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
		expect(printed.match(/\/Type \/Page\b/g)).toHaveLength(1);
		const [, width, height] = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(printed) ?? [];
		expect(Number(width)).toBeCloseTo(595.28, 0);
		expect(Number(height)).toBeCloseTo(841.89, 0);
	}
	expect(problems).toEqual([]);
});
