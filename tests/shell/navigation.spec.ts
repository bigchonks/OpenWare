import { signIn } from "@openware/e2e";
import { expect, type Page, test } from "@playwright/test";
import { colorScheme, openPage, PAGES, sidebarOf } from "./helpers.ts";

test("navigation sets the title and moves focus to the new page's heading", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
	await expect(page.getByLabel("Message to the assistant")).toBeFocused();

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
		await expect(sidebarOf(page).getByRole("button", { name: "Search" })).toBeVisible();
		await page.getByRole("main").getByRole("link", { name: "Browse apps" }).click();
		await expect(page.getByRole("heading", { level: 1, name: "Apps" })).toBeVisible();
	});
}

/** How far the page, or the part of the frame it scrolls in, is wider than its place. */
const sidewaysOverflow = (page: Page) =>
	page.evaluate(() =>
		Math.max(
			...[document.documentElement, document.querySelector(".page-view")].map((element) =>
				element === null ? 0 : element.scrollWidth - element.clientWidth,
			),
		),
	);

/** Checks the page at the brief's narrowest width and at a common phone width. */
async function expectNoSidewaysScroll(page: Page, label: string): Promise<void> {
	for (const width of [360, 390]) {
		await page.setViewportSize({ width, height: 800 });
		expect(await sidewaysOverflow(page), `${label} at ${width}px`).toBeLessThanOrEqual(0);
	}
}

test.describe("on a phone", () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test("the sidebar opens over the page and closes once a page is chosen", async ({ page }) => {
		await page.goto("/");
		const nav = page.getByRole("navigation", { name: "Main" });
		await expect(nav).toBeHidden();
		await page.getByRole("banner").getByRole("button", { name: "Open sidebar" }).click();
		await expect(nav.getByRole("link")).toHaveText(["Home", "Apps", "Files"]);
		await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");

		await nav.getByRole("link", { name: "Apps" }).click();
		await expect(page).toHaveURL(/\/apps$/);
		await expect(nav).toBeHidden();
		await expect(page.getByRole("heading", { level: 1, name: "Apps" })).toBeVisible();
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
		await expect(page.getByRole("region", { name: "Sign-in methods" })).toBeVisible();
		await expectNoSidewaysScroll(page, "/account signed in");
	});
});
