import { expect, test } from "@playwright/test";

test("the hero says what Openware is and leads to the apps and to an account", async ({ page }) => {
	await page.goto("/");
	await expect(page).toHaveTitle("Openware");
	const main = page.getByRole("main");
	await expect(main.getByRole("heading", { level: 1 })).toHaveText(/apps/i);
	await main.getByRole("button", { name: "Create free account" }).click();
	const dialog = page.getByRole("dialog", { name: "Create your account" });
	await expect(dialog.getByRole("button", { name: "Continue with Google" })).toBeFocused();
	await expect(dialog.getByLabel("Your name")).toBeVisible();
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(dialog).toBeHidden();
	await expect(page).toHaveURL(/\/$/);

	await main.getByRole("link", { name: "Browse apps" }).first().click();
	await expect(page).toHaveURL(/\/apps$/);
	await expect(page.getByRole("heading", { level: 1, name: "Apps" })).toBeVisible();
});

test("featured apps open an app and See all apps opens the catalog", async ({ page }) => {
	await page.goto("/");
	const featured = page.getByRole("region", { name: "Apps", exact: true });
	const details = featured.getByRole("link", { name: /^Details about / });
	await expect(details.first()).toBeVisible();
	expect(await details.count()).toBeLessThanOrEqual(6);
	await expect(featured.getByRole("link", { name: "Example", exact: true })).toHaveAttribute(
		"href",
		"/t/example",
	);
	await expect(featured.getByRole("link", { name: "Details about Example" })).toHaveAttribute(
		"href",
		"/apps/example",
	);

	await featured.getByRole("link", { name: "See all apps" }).click();
	await expect(page).toHaveURL(/\/apps$/);
	await expect(page.getByRole("heading", { level: 1, name: "Apps" })).toBeVisible();
	await expect(page).toHaveTitle("Apps · Openware");
});

test("with no apps published, the landing page and catalog say so", async ({ page }) => {
	await page.route("**/releases/current.json", async (route) => {
		const response = await route.fetch();
		const body = await response.json();
		body.release.tools = [];
		await route.fulfill({ response, json: body });
	});
	await page.goto("/");
	const featured = page.getByRole("region", { name: "Apps", exact: true });
	await expect(featured.getByText(/no apps/i)).toBeVisible();
	await expect(featured.getByRole("link")).toHaveCount(0);

	await page.getByRole("main").getByRole("link", { name: "Browse apps" }).first().click();
	await expect(page.getByRole("heading", { level: 1, name: "Apps" })).toBeVisible();
	await expect(page.getByRole("main").getByText(/no apps/i)).toBeVisible();
	await expect(page.getByLabel("Search apps")).toHaveCount(0);
});
