import { openTool, signIn, testFile } from "@openware/e2e";
import { expect, type Frame, type Page, test } from "@playwright/test";

type WithBridge = { bridge: { connect(): Promise<unknown> } };

/** The Attacker fixture connects to the shell only when a test tells it to. */
async function attackerFrame(page: Page): Promise<Frame> {
	await page.frameLocator('iframe[data-tool="attacker"]').locator("#status").waitFor();
	const frame = page.frames().find((candidate) => candidate.url().includes("attacker.tools."));
	if (frame === undefined) throw new Error("Attacker frame not found");
	return frame;
}

/** The loading overlay's progress indicator. */
const progress = (page: Page) => page.getByRole("main").locator("progress");

test("the app bar names the session and nothing else; the sidebar has the rest", async ({
	page,
}) => {
	await openTool(page, "example");
	await expect(page).toHaveTitle("Example");
	await expect(page).toHaveURL(/\/t\/example\?session=[\w-]+$/);
	const bar = page.getByRole("banner");
	await expect(bar.getByRole("heading", { level: 1, name: "Example", exact: true })).toBeVisible();
	await expect(bar.getByRole("link")).toHaveCount(0);
	await expect(bar.getByRole("button")).toHaveCount(0);
	await expect(bar.getByRole("combobox")).toHaveCount(0);

	const sidebar = page.getByRole("complementary", { name: "Sessions" });
	await expect(sidebar.getByRole("navigation")).toHaveCount(0);
	for (const removed of ["Home", "Apps", "Files", "Settings"]) {
		await expect(sidebar.getByRole("link", { name: removed, exact: true })).toHaveCount(0);
	}
	await expect(sidebar.getByRole("button", { name: "Sign in" })).toBeVisible();
	await sidebar.getByRole("link", { name: "Openware" }).click();
	await expect(page).toHaveURL(/\/$/);
});

test("the sidebar starts sessions and switches between them, which keep running", async ({
	page,
}) => {
	const first = await openTool(page, "example");
	const chooser = page.waitForEvent("filechooser");
	await first.getByRole("button", { name: "Open files" }).click();
	await (await chooser).setFiles(testFile("notes.txt", "Notes", "text/plain"));
	await expect(first.getByRole("cell", { name: "notes.txt" })).toBeVisible();
	const firstAddress = page.url();

	const sidebar = page.getByRole("complementary", { name: "Sessions" });
	await sidebar.getByRole("button", { name: "New session" }).click();
	await sidebar.getByRole("link", { name: "New Example session" }).click();
	await expect(page).not.toHaveURL(firstAddress);
	await expect(page.locator('iframe[data-tool="example"]')).toHaveCount(2);

	const open = sidebar.getByRole("region", { name: "Open" });
	// The first session is named after its file, so the new one takes the app's name.
	await expect(open.locator(".sidebar-row__title")).toHaveText(["notes.txt", "Example"]);
	await open.getByRole("link").first().click();
	await expect(page).toHaveURL(firstAddress);
	const shown = page.frameLocator('.workspace__session[data-shown] iframe[data-tool="example"]');
	await expect(shown.getByRole("cell", { name: "notes.txt" })).toBeVisible();

	// Closing a session that is not saved asks first, since its work goes with it.
	await open.getByRole("button", { name: "Close Example" }).click();
	await page
		.getByRole("dialog", { name: "Close Example?" })
		.getByRole("button", { name: "Close session" })
		.click();
	await expect(page.locator('iframe[data-tool="example"]')).toHaveCount(1);
	await expect(page).toHaveURL(firstAddress);

	// The sidebar folds away and the bar's first button brings it back; the choice is kept.
	await sidebar.getByRole("button", { name: "Close sidebar" }).click();
	await expect(sidebar).toBeHidden();
	await page.reload();
	await page.getByRole("banner").getByRole("button", { name: "Open sidebar" }).click();
	await expect(sidebar).toBeVisible();
});

test("a signed-in person's session is saved to the account and opens again", async ({ page }) => {
	await signIn(page, { name: "Session Keeper" });
	const example = await openTool(page, "example");
	const chooser = page.waitForEvent("filechooser");
	await example.getByRole("button", { name: "Open files" }).click();
	await (await chooser).setFiles(testFile("mix.txt", "Mix", "text/plain"));
	const bar = page.getByRole("banner");
	await expect(bar.getByRole("heading", { level: 1, name: "mix.txt" })).toBeVisible();
	await expect(bar.getByText("Saved", { exact: true })).toBeVisible();

	await page.reload();
	const reopened = page.frameLocator('iframe[data-tool="example"]');
	await expect(reopened.getByRole("cell", { name: "mix.txt" })).toBeVisible();

	const sidebar = page.getByRole("complementary", { name: "Sessions" });
	await sidebar.getByRole("button", { name: "Close mix.txt" }).click();
	await expect(page).toHaveURL(/\/apps$/);

	await openTool(page, "example");
	const saved = sidebar.getByRole("region", { name: "Saved" });
	await saved.getByRole("link", { name: /^mix\.txt/ }).click();
	const shown = page.frameLocator('.workspace__session[data-shown] iframe[data-tool="example"]');
	await expect(shown.getByRole("cell", { name: "mix.txt" })).toBeVisible();

	await sidebar.getByRole("button", { name: "Close mix.txt" }).click();
	await saved.getByRole("button", { name: "Delete mix.txt" }).click();
	await page
		.getByRole("dialog", { name: "Delete mix.txt?" })
		.getByRole("button", { name: "Delete", exact: true })
		.click();
	await expect(saved).toHaveCount(0);
});

test("the site's pages keep sessions running and lead back to them", async ({ page }) => {
	const example = await openTool(page, "example");
	const build = await page.locator('iframe[data-tool="example"]').getAttribute("data-build");
	const address = page.url();
	await page
		.getByRole("complementary", { name: "Sessions" })
		.getByRole("link", { name: "Openware" })
		.click();
	await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Apps" }).click();
	await expect(page.getByRole("heading", { level: 1, name: "Apps" })).toBeVisible();
	await expect(page.locator('iframe[data-tool="example"]')).toHaveCount(1);
	await expect(page.locator('iframe[data-tool="example"]')).toBeHidden();

	await page.getByRole("banner").getByRole("link", { name: "Sessions" }).click();
	await expect(page).toHaveURL(address);
	await expect(page.locator('iframe[data-tool="example"]')).toHaveAttribute(
		"data-build",
		build ?? "",
	);
	await expect(example.getByRole("heading", { level: 1 })).toBeVisible();
});

test("the loading overlay stays until the app connects", async ({ page }) => {
	await page.goto("/t/attacker");
	const frame = await attackerFrame(page);
	await expect(progress(page)).toBeVisible();
	await expect(page.getByRole("status")).toHaveCount(0);

	await frame.evaluate(() => (window as unknown as WithBridge).bridge.connect());
	await expect(progress(page)).toBeHidden();
});

test("an app that does not connect within 15 seconds can be reloaded", async ({ page }) => {
	await page.clock.install();
	await page.goto("/t/attacker");
	await attackerFrame(page);
	await expect(progress(page)).toBeVisible();

	await page.clock.fastForward(15_500);
	await expect(page.getByText("Attacker did not start")).toBeVisible();
	await page.getByRole("button", { name: "Reload" }).click();
	await expect(progress(page)).toBeVisible();
	await expect(page.getByText("Attacker did not start")).toHaveCount(0);
	await expect(page.getByRole("status")).toHaveCount(0);
});

test("the loading overlay leaves the update notice in reach", async ({ page }) => {
	await page.clock.install();
	await page.goto("/t/attacker");
	await attackerFrame(page);
	await page.route("**/releases/current.json", async (route) => {
		const response = await route.fetch();
		const body = await response.json();
		for (const tool of body.release.tools) if (tool.id === "attacker") tool.build = "0".repeat(32);
		await route.fulfill({ response, json: body });
	});
	await page.clock.fastForward(11_000);
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));

	const notice = page.getByRole("status");
	await expect(notice).toContainText("A new version of Attacker is available.");
	await expect(progress(page)).toBeVisible();
	await notice.getByRole("button", { name: "Load new version" }).click({ trial: true });
});

test("an app learns who is signed in even when the account loads slowly", async ({ page }) => {
	const user = await signIn(page, { name: "Slow Account" });
	await page.route("**/api/me", async (route) => {
		await new Promise((resolve) => setTimeout(resolve, 1_500));
		await route.continue();
	});
	const example = await openTool(page, "example");
	await expect(example.getByTestId("plan")).toHaveText(`${user.displayName} (Free plan)`);
});

test("an open session follows the language chosen in Settings, which is kept", async ({ page }) => {
	const example = await openTool(page, "example");
	const title = example.getByRole("heading", { level: 1 });
	await expect(title).toHaveText("Example");
	await page
		.getByRole("complementary", { name: "Sessions" })
		.getByRole("link", { name: "Openware" })
		.click();
	await page
		.getByRole("navigation", { name: "Main" })
		.getByRole("link", { name: "Settings" })
		.click();
	await page.getByRole("combobox", { name: "Language" }).selectOption("de");
	await page.getByRole("banner").getByRole("link", { name: "Sessions" }).click();
	await expect(title).toHaveText("Beispiel");
	await expect(example.locator("html")).toHaveAttribute("lang", "de");
	await page.reload();
	const again = page.frameLocator('iframe[data-tool="example"]');
	await expect(again.getByRole("heading", { level: 1 })).toHaveText("Beispiel");
});

test("the app keeps its frame contract", async ({ page }) => {
	await openTool(page, "example");
	const frame = page.locator('iframe[data-tool="example"]');
	await expect(frame).toHaveAttribute("sandbox", "allow-scripts allow-downloads");
	await expect(frame).toHaveAttribute("allow", "");
	await expect(frame).toHaveAttribute("referrerpolicy", "no-referrer");
	await expect(frame).toHaveAttribute("title", "Example");
	await expect(frame).toHaveAttribute("data-build", /\S+/);
});
