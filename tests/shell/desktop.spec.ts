import { expect, type Page, test } from "@playwright/test";

const BUILD = "d".repeat(32);
const WINDOWS = "desk-editor-windows-x86_64.exe";
const LINUX = "desk-editor-linux-x86_64.tar.gz";
const download = (os: string, file: string, size: number, digit: string) => ({
	os,
	arch: "x86_64",
	file,
	size,
	sha256: digit.repeat(64),
});

const change = (version: string, date: string, added: string[], fixed: string[]) => ({
	version,
	date,
	added,
	fixed,
});
const CHANGES = [
	change("0.1.47", "2026-11-14T12:00:00Z", ["Zoom to the selection"], ["Undo after a paste"]),
	change("0.1.46", "2026-11-13T12:00:00Z", ["Export as FLAC", "Import MP3 files"], []),
	change("0.1.44", "2026-11-11T12:00:00Z", [], ["Playback past the last clip"]),
];

/** Adds a desktop app to the release the shell reads, and answers its Windows download. */
async function withDesktopApp(page: Page, extra: Record<string, unknown> = {}): Promise<void> {
	await page.route("**/releases/current.json", async (route) => {
		const manifest = await (await route.fetch()).json();
		manifest.release.tools.push({
			id: "desk-editor",
			name: "Desk editor",
			description: "Edits on the desk.",
			project: "desk-editor",
			capabilities: [],
			telemetry_events: [],
			build: BUILD,
			commit: "c".repeat(40),
			downloads: [
				download("windows", WINDOWS, 13_708_800, "a"),
				download("linux", LINUX, 5_242_880, "b"),
			],
			...extra,
		});
		await route.fulfill({ json: manifest });
	});
	await page.route(`**/${BUILD}/${WINDOWS}`, (route) =>
		route.fulfill({
			body: "not a program",
			headers: {
				"Content-Type": "application/vnd.microsoft.portable-executable",
				"Content-Disposition": `attachment; filename="${WINDOWS}"`,
			},
		}),
	);
}

/** Makes the browser report the system a visitor would have. */
async function visitFrom(page: Page, platform: string, userAgent: string): Promise<void> {
	await page.addInitScript(
		([reportedPlatform, reportedAgent]) => {
			const report = (name: string, value: unknown) =>
				Object.defineProperty(Navigator.prototype, name, { get: () => value });
			report("platform", reportedPlatform);
			report("userAgent", reportedAgent);
			report("userAgentData", undefined);
		},
		[platform, userAgent],
	);
}

test("a desktop app's card leads to its downloads, not to a workspace", async ({
	page,
	browserName,
}) => {
	await withDesktopApp(page);
	await visitFrom(page, "Win32", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
	await page.goto("/apps?q=desk");
	const card = page.getByRole("article").filter({ hasText: "Desk editor" });
	await expect(card.getByText("Desktop app")).toBeVisible();
	await card.getByRole("link", { name: "Desk editor", exact: true }).click();
	await expect(page).toHaveURL(/\/apps\/desk-editor$/);
	await expect(page.getByRole("heading", { level: 1, name: "Desk editor" })).toBeVisible();

	const own = page.getByRole("link", { name: "Download for Windows" }).first();
	await expect(own).toHaveAttribute("href", new RegExp(`/${BUILD}/${WINDOWS}$`));
	await expect(page.getByRole("link", { name: /^Open / })).toHaveCount(0);

	const downloads = page.getByRole("region", { name: "Downloads" });
	const windows = downloads.getByRole("listitem").filter({ hasText: "Windows" });
	await expect(windows).toContainText("64-bit, 13 MB");
	await expect(windows).toContainText("a".repeat(64));
	const linux = downloads.getByRole("listitem").filter({ hasText: "Linux" });
	await expect(linux).toContainText("64-bit, 5 MB");
	await expect(linux.getByRole("link", { name: "Download for Linux" })).toHaveAttribute(
		"href",
		new RegExp(`/${BUILD}/${LINUX}$`),
	);

	// WebKit saves a file the tool origin sends, but not this test's stand-in for it.
	if (browserName === "webkit") return;
	const saved = page.waitForEvent("download");
	await own.click();
	expect((await saved).suggestedFilename()).toBe(WINDOWS);
});

test("a desktop app's page shows its version and what each version changed", async ({ page }) => {
	await withDesktopApp(page, { version: "0.1.47", changes: CHANGES });
	await visitFrom(page, "Win32", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
	await page.goto("/apps/desk-editor");
	await expect(page.getByText("Version 0.1.47, 64-bit, 13 MB")).toBeVisible();
	await expect(page.getByRole("term")).toContainText([
		"Version",
		"Build",
		"Source commit",
		"Release date",
	]);
	const facts = page.getByRole("region", { name: "Version", exact: true });
	await expect(facts.getByRole("definition").first()).toHaveText("0.1.47");

	const news = page.getByRole("region", { name: "What's new" });
	await expect(news.getByRole("heading", { level: 2, name: "What's new" })).toBeVisible();
	await expect(news.getByRole("heading", { level: 3 })).toHaveText([
		"Version 0.1.47",
		"Earlier versions",
	]);
	await expect(news.getByRole("heading", { level: 4 })).toHaveText(["New", "Fixed"]);
	await expect(news.getByText("Zoom to the selection")).toBeVisible();
	await expect(news.getByText("Undo after a paste")).toBeVisible();
	await expect(news.getByText("Export as FLAC")).toBeHidden();

	const older = news.getByRole("group");
	await expect(older).toHaveCount(2);
	await expect(older.first()).toContainText("Version 0.1.46");
	await expect(older.first()).toContainText("2 changes");
	await expect(older.last()).toContainText("1 change");
	await older.first().getByText("Version 0.1.46").click();
	await expect(news.getByText("Export as FLAC")).toBeVisible();
	await expect(news.getByText("Import MP3 files")).toBeVisible();
	await expect(news.getByText("Playback past the last clip")).toBeHidden();

	// The downloads come before what is new, and the page does not scroll sideways on a phone.
	const downloads = page.getByRole("region", { name: "Downloads" });
	const [downloadsBox, newsBox] = [await downloads.boundingBox(), await news.boundingBox()];
	expect(downloadsBox?.y ?? 0).toBeLessThan(newsBox?.y ?? 0);
	await page.setViewportSize({ width: 360, height: 740 });
	await expect(news).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test("a desktop app without a version or changes shows neither", async ({ page }) => {
	await withDesktopApp(page);
	await visitFrom(page, "Win32", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
	await page.goto("/apps/desk-editor");
	await expect(page.getByText("64-bit, 13 MB").first()).toBeVisible();
	await expect(page.getByText(/Version \d/)).toHaveCount(0);
	await expect(page.getByRole("heading", { name: "What's new" })).toHaveCount(0);
	await expect(page.getByRole("term")).toContainText(["Build", "Source commit", "Release date"]);
	await expect(page.getByRole("term").filter({ hasText: /^Version$/ })).toHaveCount(0);
});

test("a visitor whose system has no build sees where the app is available", async ({ page }) => {
	await withDesktopApp(page);
	await visitFrom(page, "MacIntel", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)");
	await page.goto("/apps/desk-editor");
	await expect(page.getByText("Available for Windows and Linux.")).toBeVisible();
	await expect(page.getByRole("link", { name: /^Download for/ })).toHaveCount(2);
});

test("a desktop app's workspace address shows its details page", async ({ page }) => {
	await withDesktopApp(page);
	await page.goto("/t/desk-editor");
	await expect(page).toHaveURL(/\/apps\/desk-editor$/);
	await expect(page.getByRole("heading", { level: 1, name: "Desk editor" })).toBeVisible();
	await expect(
		page.getByRole("complementary", { name: "Sidebar" }).getByRole("link", { name: "Apps" }),
	).toBeVisible();
	await expect(page.locator("iframe")).toHaveCount(0);
});
