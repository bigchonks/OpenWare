import { expect, test } from "@playwright/test";

test("the hero says what Openware is and leads to the apps and to an account", async ({ page }) => {
	await page.goto("/");
	await expect(page).toHaveTitle("Openware");
	const main = page.getByRole("main");
	await expect(main.getByRole("heading", { level: 1 })).toHaveText(
		"Open source apps for everyday work",
	);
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

test("the hero's orbit circles every app, out of the way of screen readers", async ({ page }) => {
	await page.goto("/");
	const orbit = page.locator(".orbit");
	await expect(orbit).toHaveAttribute("aria-hidden", "true");
	const names = await page.evaluate(async () => {
		const response = await fetch("/releases/current.json");
		const body = (await response.json()) as { release: { tools: { id: string; name: string }[] } };
		return body.release.tools.filter((tool) => tool.id !== "openware").map((tool) => tool.name);
	});
	expect(await orbit.locator(".orbit__tile").count()).toBeGreaterThanOrEqual(names.length);
});

test("the header leads to the desktop app's downloads on a release that has it", async ({
	page,
}) => {
	await page.goto("/");
	const hasDesktopApp = await page.evaluate(async () => {
		const response = await fetch("/releases/current.json");
		const body = (await response.json()) as { release: { tools: { id: string }[] } };
		return body.release.tools.some((tool) => tool.id === "openware");
	});
	const download = page.getByRole("banner").getByRole("link", { name: "Download" });
	if (!hasDesktopApp) {
		await expect(download).toHaveCount(0);
		return;
	}
	await download.click();
	await expect(page).toHaveURL(/\/apps\/openware$/);
	await expect(download).toHaveAttribute("aria-current", "page");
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
	await expect(page.locator(".orbit__tile")).toHaveCount(0);

	await page.getByRole("main").getByRole("link", { name: "Browse apps" }).first().click();
	await expect(page.getByRole("heading", { level: 1, name: "Apps" })).toBeVisible();
	await expect(page.getByRole("main").getByText(/no apps/i)).toBeVisible();
	await expect(page.getByLabel("Search apps")).toHaveCount(0);
});
