import { signIn } from "@openware/e2e";
import { expect, type Page, test } from "@playwright/test";
import { colorScheme, openPage, PAGES } from "./helpers.ts";

test("navigation sets the title and moves focus to the new page's heading", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
	await expect(page.locator("body")).toBeFocused();

	await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Files" }).click();
	await expect(page).toHaveURL(/\/files$/);
	await expect(page).toHaveTitle("Files · Openware");
	await expect(page.getByRole("heading", { level: 1, name: "Files" })).toBeFocused();
});

test("every page is dark and offers no theme choice", async ({ page }) => {
	await page.emulateMedia({ colorScheme: "light" });
	for (const entry of PAGES) {
		await openPage(page, entry);
		await expect(page.getByLabel(/theme/i), entry.path).toHaveCount(0);
		expect(await colorScheme(page), entry.path).toBe("dark");
	}
});

for (const path of ["/nowhere", "/apps/no-such-app", "/t/no-such-app"]) {
	test(`${path} shows the not-found page`, async ({ page }) => {
		await page.goto(path);
		await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
		await expect(page).toHaveTitle("Page not found · Openware");
		await expect(page.getByRole("banner").getByRole("button", { name: "Search" })).toBeVisible();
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

	test("the navigation is a tab bar along the bottom edge", async ({ page }) => {
		await page.goto("/");
		const nav = page.getByRole("navigation", { name: "Main" });
		await expect(nav.getByRole("link")).toHaveText(["Home", "Apps", "Files", "Settings"]);
		await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
		const box = await nav.boundingBox();
		expect(box?.width).toBe(390);
		expect((box?.y ?? 0) + (box?.height ?? 0)).toBe(844);

		await nav.getByRole("link", { name: "Apps" }).click();
		await expect(page).toHaveURL(/\/apps$/);
		await expect(nav.getByRole("link", { name: "Apps" })).toHaveAttribute("aria-current", "page");
		await expect(nav.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
	});

	test("the tab bar never covers the end of a page", async ({ page }) => {
		await page.goto("/settings");
		const last = page.getByRole("contentinfo").getByText(/^Release/);
		await last.scrollIntoViewIfNeeded();
		await page.mouse.wheel(0, 10_000);
		const nav = await page.getByRole("navigation", { name: "Main" }).boundingBox();
		await expect
			.poll(async () => {
				const box = await last.boundingBox();
				return (box?.y ?? 0) + (box?.height ?? 0);
			})
			.toBeLessThanOrEqual(nav?.y ?? 0);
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
