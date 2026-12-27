import { signIn } from "@openware/e2e";
import { expect, type Locator, test } from "@playwright/test";
import { sidebarOf } from "./helpers.ts";

test("Home asks what to make, and has the apps and the desktop app", async ({ page }) => {
	await page.goto("/");
	await expect(page).toHaveTitle("Openware");
	await expect(page.getByRole("heading", { level: 1 })).toHaveText("What do you want to make?");
	await expect(page.getByLabel("Message to the assistant")).toBeFocused();
	const apps = page.getByRole("region", { name: "Apps", exact: true });
	await expect(apps.getByRole("link", { name: /^Example / })).toHaveAttribute("href", "/t/example");

	const hasDesktopApp = await page.evaluate(async () => {
		const response = await fetch("/releases/current.json");
		const body = (await response.json()) as { release: { tools: { id: string }[] } };
		return body.release.tools.some((tool) => tool.id === "openware");
	});
	const desktop = page.getByRole("complementary", { name: "Openware for desktop" });
	await expect(desktop).toHaveCount(hasDesktopApp ? 1 : 0);
	if (hasDesktopApp) {
		const top = async (part: Locator) => (await part.boundingBox())?.y ?? Number.NaN;
		const strip = await top(desktop);
		expect(strip).toBeGreaterThan(await top(page.getByLabel("Message to the assistant")));
		expect(strip).toBeLessThan(await top(apps));
		await desktop.getByRole("link", { name: "All downloads" }).click();
		await expect(page).toHaveURL(/\/apps\/openware$/);
	}
});

test("Home lists the documents changed last", async ({ page }) => {
	await signIn(page, { name: "Home Tester" });
	await page.goto("/");
	await expect(page.getByRole("region", { name: "Recent" })).toHaveCount(0);
	await page.getByRole("link", { name: /^Notes / }).click();
	await expect(page).toHaveURL(/\/t\/notes\?session=/);
	const address = page.url();
	await sidebarOf(page).getByRole("link", { name: "Home" }).click();
	const recent = page.getByRole("main").getByRole("region", { name: "Recent" });
	await recent.getByRole("link", { name: /^Notes Open now/ }).click();
	await expect(page).toHaveURL(address);
});

test("with no apps published, Home and the catalog say so", async ({ page }) => {
	await page.route("**/releases/current.json", async (route) => {
		const response = await route.fetch();
		const body = await response.json();
		body.release.tools = [];
		await route.fulfill({ response, json: body });
	});
	await page.goto("/");
	const apps = page.getByRole("region", { name: "Apps", exact: true });
	await expect(apps.getByText(/no apps/i)).toBeVisible();
	await expect(apps.getByRole("link")).toHaveCount(0);
	await sidebarOf(page).getByRole("link", { name: "Apps" }).click();
	await expect(page.getByRole("main").getByText(/no apps/i)).toBeVisible();
	await expect(page.getByLabel("Search apps")).toHaveCount(0);
});
