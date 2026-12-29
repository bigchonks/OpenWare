import { openTool } from "@openware/e2e";
import { expect, type FrameLocator, type Locator, type Page } from "@playwright/test";

/** The scratch file the Receiver test fixture keeps, and its text. */
export const SAMPLE = { path: "samples/note.txt", name: "note.txt", text: "A note from Receiver" };

/** Opens the Receiver fixture (tests/security/tools/receiver), which shows what files.open returns. */
export async function openReceiver(page: Page): Promise<FrameLocator> {
	return openTool(page, "receiver");
}

/** Has the Receiver fixture keep its sample file in this browser's storage. */
export async function keepSample(page: Page): Promise<void> {
	const receiver = await openReceiver(page);
	await receiver.getByRole("button", { name: "Keep a sample file" }).click();
	await expect(receiver.getByText(`Kept ${SAMPLE.path}`)).toBeVisible();
}

/** The shell's notification holding `text`. */
export function toast(page: Page, text: string | RegExp) {
	return page.getByRole("status").filter({ hasText: text });
}

export const sidebarOf = (page: Page): Locator =>
	page.getByRole("complementary", { name: "Sidebar" });

/** Opens Settings with the list of the working files apps keep in this browser. */
export async function openWorkingFiles(page: Page): Promise<Locator> {
	await page.goto("/settings");
	const storage = page.getByRole("region", { name: "Storage" });
	await storage.getByText("Show the files").click();
	return storage;
}

/** The colour scheme the shell page is drawn in. */
export function colorScheme(page: Page): Promise<string> {
	return page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
}

const detailsLink = (page: Page) =>
	page.getByRole("link", { name: "Details about Example" }).first();

/**
 * Every kind of shell page a signed-out visitor sees, with what each shows only once its content
 * has loaded in a new browser context.
 */
export const PAGES: { path: string; ready: (page: Page) => Locator[] }[] = [
	{ path: "/", ready: (page) => [page.getByRole("link", { name: /^Example / })] },
	{ path: "/apps", ready: (page) => [detailsLink(page)] },
	{
		path: "/apps/example",
		ready: (page) => [page.getByRole("heading", { name: "What it can do" })],
	},
	{ path: "/files", ready: (page) => [page.getByText("No files yet")] },
	{
		path: "/about",
		ready: (page) => [page.getByRole("heading", { name: "Good to know" })],
	},
	{
		path: "/settings",
		ready: (page) => [
			page.getByText("No app is using storage in this browser."),
			page.getByRole("region", { name: "About this site" }).getByRole("definition").first(),
		],
	},
	{
		path: "/account",
		ready: (page) => [page.getByRole("button", { name: "Continue with Google" })],
	},
	{
		path: "/t/example",
		ready: (page) => [
			page.frameLocator('iframe[data-tool="example"]').getByRole("heading", { name: "Example" }),
		],
	},
	{ path: "/nowhere", ready: (page) => [page.getByRole("heading", { name: "Page not found" })] },
];

/** Opens a page from `PAGES` and waits until its content has loaded. */
export async function openPage(page: Page, entry: (typeof PAGES)[number]): Promise<void> {
	await page.goto(entry.path);
	for (const locator of entry.ready(page)) await expect(locator).toBeVisible();
}
