import { openTool, signIn } from "@openware/e2e";
import { expect, type Page, test } from "@playwright/test";

// The app is the Album fixture (tests/security/tools/album), whose documents have files in them.

const saved = (page: Page, text: string) =>
	expect(page.getByRole("banner").getByText(text, { exact: true })).toBeVisible();
const album = (page: Page) => page.frameLocator('iframe[data-tool="album"]');
const files = (page: Page) => album(page).getByRole("list", { name: "Files" });

test("a document opens on another computer with its pictures, which are sent once", async ({
	page,
	browser,
}) => {
	await signIn(page, { name: "Traveller" });
	const sent: { request: string; size: number }[] = [];
	page.on("request", (request) => {
		const { pathname } = new URL(request.url());
		if (request.method() !== "GET" && /session/.test(pathname))
			sent.push({
				request: `${request.method()} ${pathname.split("/")[2]}`,
				size: request.postDataBuffer()?.length ?? 0,
			});
	});
	await openTool(page, "album");
	await album(page).getByRole("button", { name: "Add a picture" }).click();
	await expect(files(page)).toHaveText("beach.png: 5000 bytes");
	await expect.poll(() => sent.map(({ request }) => request)).toContain("PUT session-files");
	await saved(page, "Saved");

	await album(page).getByLabel("Text").fill("We went to the beach");
	await expect
		.poll(() => sent.map(({ request }) => request))
		.toEqual(["PUT work-sessions", "PUT session-files", "PATCH work-sessions"]);
	expect(sent.at(-1)?.size).toBeLessThan(1000);
	await saved(page, "Saved");

	const elsewhere = await browser.newContext({ storageState: await page.context().storageState() });
	const other = await elsewhere.newPage();
	await other.goto("/files");
	await other
		.getByRole("region", { name: "Documents" })
		.getByRole("link", { name: /^Summer/ })
		.click();
	await expect(files(other)).toHaveText("beach.png: 5000 bytes");
	await expect(album(other).getByLabel("Text")).toHaveValue("We went to the beach");
	// It has the picture itself from then on.
	await other.route("**/api/session-files/**", (route) => route.abort());
	await other.reload();
	await expect(files(other)).toHaveText("beach.png: 5000 bytes");
	await elsewhere.close();
});

test("a video too large for the cloud stays on this device, and the page says so", async ({
	page,
}) => {
	// The app hands over a hundred megabytes, which takes a slow computer a while.
	test.slow();
	await signIn(page, { name: "Filmmaker" });
	await openTool(page, "album");
	await album(page).getByLabel("Text").fill("My film");
	await album(page).getByRole("button", { name: "Add a long video" }).click();
	const problem =
		"holiday.mp4 is only on this device. The file is 110 MB, and the cloud takes files of up to 100 MB.";
	await expect(page.getByRole("alert").filter({ hasText: problem })).toBeVisible({
		timeout: 60_000,
	});
	await saved(page, "Partly saved");
	await page.reload();
	await expect(files(page)).toHaveText("holiday.mp4: 115343360 bytes", { timeout: 60_000 });
	await expect(album(page).getByLabel("Text")).toHaveValue("My film");
});
