import { openTool, signIn } from "@openware/e2e";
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

const frameHeight = async (page: Page, id: string) =>
	(await page.locator(`iframe[data-tool="${id}"]`).boundingBox())?.height ?? 0;

test("the app bar names the app and links to its details", async ({ page }) => {
	await openTool(page, "example");
	await expect(page).toHaveTitle("Example");
	const bar = page.getByRole("banner");
	await expect(bar.getByRole("heading", { level: 1, name: "Example", exact: true })).toBeVisible();
	await expect(bar.getByRole("combobox", { name: "Language", exact: true })).toBeVisible();
	await expect(bar.getByRole("button", { name: "Search" })).toBeVisible();

	await bar.getByRole("link", { name: "Details" }).click();
	await expect(page).toHaveURL(/\/apps\/example$/);
	await expect(page.getByRole("heading", { level: 1, name: "Example" })).toBeVisible();
});

test("focus mode hides the app bar's chrome until it is turned off", async ({ page }) => {
	await openTool(page, "example");
	const bar = page.getByRole("banner");
	const toggle = bar.getByRole("button", { name: "Focus mode" });
	const language = bar.getByRole("combobox", { name: "Language", exact: true });
	const chrome = [
		bar.getByRole("link", { name: "Openware home" }),
		bar.getByRole("link", { name: "Details" }),
	];
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	const before = await frameHeight(page, "example");

	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	for (const control of chrome) await expect(control).toBeHidden();
	await expect(toggle).toBeVisible();
	await expect(language).toBeVisible();
	await expect.poll(() => frameHeight(page, "example")).toBeGreaterThan(before);

	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	for (const control of chrome) await expect(control).toBeVisible();
	await expect.poll(() => frameHeight(page, "example")).toBe(before);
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

test("an app follows the language chosen in the app bar, which is kept", async ({ page }) => {
	const example = await openTool(page, "example");
	const title = example.getByRole("heading", { level: 1 });
	await expect(title).toHaveText("Example");
	await page.getByLabel("Language").selectOption("de");
	await expect(title).toHaveText("Beispiel");
	await expect(example.locator("html")).toHaveAttribute("lang", "de");
	await page.getByLabel("Language").selectOption("ar");
	await expect(title).toHaveText("مثال");
	await expect(example.locator("html")).toHaveAttribute("dir", "rtl");
	await page.reload();
	await expect(page.getByLabel("Language")).toHaveValue("ar");
	const again = page.frameLocator('iframe[data-tool="example"]');
	await expect(again.getByRole("heading", { level: 1 })).toHaveText("مثال");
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
