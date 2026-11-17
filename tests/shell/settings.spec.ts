import { expect, type Page, test } from "@playwright/test";
import { colorScheme, keepSample } from "./helpers.ts";

const STAGING = "http://staging.app.localhost:4173";

test("the Colour theme choice drives the header's Theme select and persists", async ({ page }) => {
	await page.goto("/settings");
	const themes = page.getByRole("group", { name: "Colour theme" });
	const select = page.getByRole("banner").getByRole("combobox", { name: "Theme", exact: true });

	await themes.getByRole("radio", { name: "Light" }).check();
	await expect(select).toHaveValue("light");
	await expect.poll(() => colorScheme(page)).toBe("light");

	await page.reload();
	await expect(themes.getByRole("radio", { name: "Light" })).toBeChecked();
	await expect(select).toHaveValue("light");
	await expect.poll(() => colorScheme(page)).toBe("light");

	await themes.getByRole("radio", { name: "Dark" }).check();
	await expect(select).toHaveValue("dark");
	await expect(themes.getByRole("radio", { name: "Light" })).not.toBeChecked();
	await expect.poll(() => colorScheme(page)).toBe("dark");
});

test("the header's Theme select drives the Colour theme choice", async ({ page }) => {
	await page.goto("/settings");
	const themes = page.getByRole("group", { name: "Colour theme" });
	await page.getByLabel("Theme").selectOption("light");
	await expect(themes.getByRole("radio", { name: "Light" })).toBeChecked();
	await expect.poll(() => colorScheme(page)).toBe("light");
});

test("Storage clears what an app keeps in this browser", async ({ page }) => {
	await keepSample(page);
	await page.goto("/settings");
	const storage = page.getByRole("region", { name: "Storage" });
	await storage.getByRole("button", { name: "Clear Receiver storage" }).click();
	const dialog = page.getByRole("dialog", { name: "Clear storage" });
	await expect(dialog).not.toContainText("Request from");
	await dialog.getByRole("button", { name: "Clear", exact: true }).click();
	await expect(storage.getByText("No app is using storage in this browser.")).toBeVisible();
	// The Clear button went with its row; focus moves to the card's heading instead of the page top.
	await expect(storage.getByRole("heading", { name: "Storage" })).toBeFocused();
});

/**
 * Opens Settings on `origin` and returns its About this site card, once the release is shown. The
 * update spec publishes, promotes and rolls back releases on the same stack while this runs, so the
 * page is answered with the release read here instead of reading a later one for itself.
 */
async function aboutThisSite(page: Page, origin: string) {
	const current = await (await page.request.get(`${origin}/releases/current.json`)).json();
	await page.route("**/releases/current.json", (route) => route.fulfill({ json: current }));
	await page.goto(`${origin}/settings`);
	const about = page.getByRole("region", { name: "About this site" });
	await expect(about).toContainText(current.release.id);
	await expect(about).toContainText(current.release.commit.slice(0, 7));
	return about;
}

test("About this site names the environment, release and source", async ({ page }) => {
	const about = await aboutThisSite(page, "");
	await expect(about.getByRole("definition").first()).toHaveText("Production");
	await expect(page.getByRole("banner").getByText("Staging", { exact: true })).toHaveCount(0);
});

test("the staging site says so in the header and in About this site", async ({ page }) => {
	const about = await aboutThisSite(page, STAGING);
	await expect(about.getByRole("definition").first()).toHaveText("Staging");
	await expect(page.getByRole("banner").getByText("Staging", { exact: true })).toBeVisible();
});
