import { addCloudFile, openTool, signIn, testFile } from "@openware/e2e";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { keepSample, openWorkingFiles, SAMPLE, toast } from "./helpers.ts";

const banner = (page: Page, text: string) => page.getByRole("main").getByText(text);

/** Expects the Open with dialog to offer exactly these apps, in any order. */
async function expectChoices(dialog: Locator, apps: string[]): Promise<void> {
	await expect(dialog).toBeVisible();
	const offered = await dialog.getByRole("list").getByRole("button").allTextContents();
	expect(offered.sort()).toEqual([...apps].sort());
}

/** Hands the Receiver's sample file to Example from the list in Settings. */
async function handSampleToExample(page: Page): Promise<void> {
	await keepSample(page);
	const storage = await openWorkingFiles(page);
	await storage.getByRole("button", { name: `Open with ${SAMPLE.path}` }).click();
	const dialog = page.getByRole("dialog", { name: "Open with" });
	await expect(dialog).not.toContainText("Request from");
	await expectChoices(dialog, ["Example"]);
	await dialog.getByRole("button", { name: "Example", exact: true }).click();
	await expect(page).toHaveURL(/\/t\/example\?session=[\w-]+$/);
}

/** Opens files in Example through the native picker. */
async function openInExample(page: Page, name: string): Promise<void> {
	const example = page.frameLocator('iframe[data-tool="example"]');
	const chooser = page.waitForEvent("filechooser");
	await example.getByRole("button", { name: "Open files" }).click();
	await (await chooser).setFiles(testFile(name, "Picked by hand", "text/plain"));
	await expect(example.getByRole("cell", { name })).toBeVisible();
}

const READY = `${SAMPLE.name} is ready to open in Example. Use the app's open button.`;

test("a device file opens in another app without a file picker", async ({ page }) => {
	let pickerShown = false;
	page.on("filechooser", () => {
		pickerShown = true;
	});
	await handSampleToExample(page);
	await expect(banner(page, READY)).toBeVisible();
	await expect(page.getByRole("status").filter({ hasText: READY })).toHaveCount(0);

	const example = page.frameLocator('iframe[data-tool="example"]');
	await example.getByRole("button", { name: "Open files" }).click();
	await expect(toast(page, `Opened ${SAMPLE.name}`)).toContainText("Example");
	await expect(example.getByRole("cell", { name: SAMPLE.name })).toBeVisible();
	await expect(banner(page, READY)).toBeHidden();
	expect(pickerShown).toBe(false);
});

test("a handed file stays in this page only and is never uploaded", async ({ page }) => {
	const sent: string[] = [];
	page.on("request", (request) => {
		const { pathname } = new URL(request.url());
		if (request.method() === "GET" || !pathname.startsWith("/api/")) return;
		// Usage events carry an event name and counts, never file contents.
		if (pathname !== "/api/telemetry") sent.push(`${request.method()} ${pathname}`);
	});
	await handSampleToExample(page);
	await expect(banner(page, READY)).toBeVisible();

	await page.reload();
	const example = page.frameLocator('iframe[data-tool="example"]');
	await expect(example.getByRole("button", { name: "Open files" })).toBeVisible();
	await expect(banner(page, READY)).toHaveCount(0);
	await openInExample(page, "picked.txt");
	await expect(example.getByRole("cell", { name: SAMPLE.name })).toHaveCount(0);
	expect(sent).toEqual([]);
});

test("Discard drops the handed file and the app's picker opens as usual", async ({ page }) => {
	await handSampleToExample(page);
	await page.getByRole("button", { name: "Discard" }).click();
	await expect(banner(page, READY)).toBeHidden();
	await openInExample(page, "picked.txt");
	await expect(
		page.frameLocator('iframe[data-tool="example"]').getByRole("cell", { name: SAMPLE.name }),
	).toHaveCount(0);
});

test("a cloud file waits while the app asks for another type", async ({ page }) => {
	await signIn(page, { name: "Handoff Tester" });
	await addCloudFile(page, testFile("report.txt", "Quarterly report", "text/plain"));
	await page.goto("/files");
	await page.getByRole("button", { name: "Open with report.txt" }).click();
	const dialog = page.getByRole("dialog", { name: "Open with" });
	await expectChoices(dialog, ["Example", "Receiver"]);
	await dialog.getByRole("button", { name: "Receiver", exact: true }).click();
	await expect(page).toHaveURL(/\/t\/receiver\?session=[\w-]+$/);
	await expect(
		banner(page, "report.txt is ready to open in Receiver. Use the app's open button."),
	).toBeVisible();

	const receiver = page.frameLocator('iframe[data-tool="receiver"]');
	const chooser = page.waitForEvent("filechooser");
	await receiver.getByRole("button", { name: "Open a PDF" }).click();
	await expect(
		banner(page, "Receiver does not open this type of file, so report.txt was not handed over."),
	).toBeVisible();
	await (await chooser).setFiles(testFile("a.pdf", "%PDF-1.4", "application/pdf"));
	await expect(receiver.getByText("Opened a.pdf (application/pdf): %PDF-1.4")).toBeVisible();

	await receiver.getByRole("button", { name: "Open a file" }).click();
	await expect(
		receiver.getByText("Opened report.txt (text/plain): Quarterly report"),
	).toBeVisible();
	await expect(toast(page, "Opened report.txt")).toContainText("Receiver");
	await expect(page.getByRole("button", { name: "Discard" })).toHaveCount(0);
});

test("a file an app saves can be opened in another app", async ({ page }) => {
	const example = await openTool(page, "example");
	const chooser = page.waitForEvent("filechooser");
	await example.getByRole("button", { name: "Open files" }).click();
	await (await chooser).setFiles(testFile("wiki.txt", "Wikipedia", "text/plain"));
	await expect(example.getByRole("cell", { name: "wiki.txt" })).toBeVisible();

	const download = page.waitForEvent("download");
	await example.getByRole("button", { name: "Save report" }).click();
	await download;
	await toast(page, "Saved checksums.txt")
		.getByRole("button", { name: "Open in another app" })
		.click();
	const dialog = page.getByRole("dialog", { name: "Open with" });
	await expectChoices(dialog, ["Receiver"]);
	await dialog.getByRole("button", { name: "Receiver", exact: true }).click();

	await expect(page).toHaveURL(/\/t\/receiver\?session=[\w-]+$/);
	const receiver = page.frameLocator('iframe[data-tool="receiver"]');
	await receiver.getByRole("button", { name: "Open a file" }).click();
	await expect(receiver.getByText("Opened checksums.txt (text/plain)")).toBeVisible();
});

test("an app sends a file it made to another app, without saving it first", async ({ page }) => {
	let downloaded = false;
	page.on("download", () => {
		downloaded = true;
	});
	const example = await openTool(page, "example");
	const chooser = page.waitForEvent("filechooser");
	await example.getByRole("button", { name: "Open files" }).click();
	await (await chooser).setFiles(testFile("wiki.txt", "Wikipedia", "text/plain"));
	await expect(example.getByRole("cell", { name: "wiki.txt" })).toBeVisible();

	// Cancel sends nothing and leaves the person in the app.
	await example.getByRole("button", { name: "Send report" }).click();
	const dialog = page.getByRole("dialog", { name: "Open with" });
	await expectChoices(dialog, ["Receiver"]);
	await expect(dialog).toContainText("Choose an app to open checksums.txt.");
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await expect(dialog).toBeHidden();
	await expect(page).toHaveURL(/\/t\/example\?session=[\w-]+$/);

	await example.getByRole("button", { name: "Send report" }).click();
	await dialog.getByRole("button", { name: "Receiver", exact: true }).click();
	await expect(page).toHaveURL(/\/t\/receiver\?session=[\w-]+$/);
	await expect(banner(page, "checksums.txt is ready to open in Receiver.")).toBeVisible();
	const receiver = page.frameLocator('iframe[data-tool="receiver"]');
	await receiver.getByRole("button", { name: "Open a file" }).click();
	await expect(receiver.getByText("Opened checksums.txt (text/plain)")).toBeVisible();
	expect(downloaded).toBe(false);
});
