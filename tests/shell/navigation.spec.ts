import { expect, type Page, test } from "@playwright/test";
import { signIn } from "@suite/e2e";
import { openPage, PAGES } from "./helpers.ts";

test("navigation sets the title and moves focus to the new page's heading", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
	await expect(page.locator("body")).toBeFocused();

	await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Files" }).click();
	await expect(page).toHaveURL(/\/files$/);
	await expect(page).toHaveTitle("Files · Suite");
	await expect(page.getByRole("heading", { level: 1, name: "Files" })).toBeFocused();
});

test("every page has one Theme select and nothing else labelled theme", async ({ page }) => {
	for (const entry of PAGES) {
		await openPage(page, entry);
		const theme = page.getByLabel(/theme/i);
		await expect(theme, entry.path).toHaveCount(1);
		await expect(theme, entry.path).toHaveAccessibleName("Theme");
		const values = await theme
			.locator("option")
			.evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
		expect(values, entry.path).toEqual(["system", "light", "dark"]);
	}
});

for (const path of ["/nowhere", "/apps/no-such-app", "/t/no-such-app"]) {
	test(`${path} shows the not-found page`, async ({ page }) => {
		await page.goto(path);
		await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
		await expect(page).toHaveTitle("Page not found · Suite");
		await expect(
			page.getByRole("banner").getByRole("combobox", { name: "Theme", exact: true }),
		).toBeVisible();
		await page.getByRole("main").getByRole("link", { name: "Browse apps" }).click();
		await expect(page.getByRole("heading", { level: 1, name: "Apps" })).toBeVisible();
	});
}

const sidewaysOverflow = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Checks the page at the brief's narrowest width and at a common phone width. */
async function expectNoSidewaysScroll(page: Page, label: string): Promise<void> {
	for (const width of [360, 390]) {
		await page.setViewportSize({ width, height: 800 });
		expect(await sidewaysOverflow(page), `${label} at ${width}px`).toBeLessThanOrEqual(0);
	}
}

test.describe("on a phone", () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test("the header collapses its navigation into a menu", async ({ page }) => {
		await page.goto("/");
		const header = page.getByRole("banner");
		const menu = header.getByRole("button", { name: "Menu" });
		const nav = header.getByRole("navigation", { name: "Main" });
		await expect(menu).toHaveAttribute("aria-expanded", "false");
		await expect(nav).toBeHidden();

		await menu.click();
		await expect(menu).toHaveAttribute("aria-expanded", "true");
		await expect(nav.getByRole("link", { name: "Apps" })).toBeVisible();
		await expect(header.getByRole("combobox", { name: "Theme", exact: true })).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(menu).toHaveAttribute("aria-expanded", "false");
		await expect(nav).toBeHidden();
		await expect(menu).toBeFocused();

		await menu.click();
		await nav.getByRole("link", { name: "Apps" }).click();
		await expect(page).toHaveURL(/\/apps$/);
		await expect(menu).toHaveAttribute("aria-expanded", "false");
	});

	for (const entry of PAGES) {
		test(`${entry.path} does not scroll sideways`, async ({ page }) => {
			await openPage(page, entry);
			await expectNoSidewaysScroll(page, entry.path);
		});
	}

	test("the signed-in account page does not scroll sideways", async ({ page }) => {
		const user = await signIn(page, { name: "Phone Tester" });
		await page.goto("/account");
		await expect(page.getByRole("heading", { level: 2, name: user.displayName })).toBeVisible();
		await expect(page.getByText("Passkey 1", { exact: true })).toBeVisible();
		await expectNoSidewaysScroll(page, "/account signed in");
	});
});
