import { expect, test } from "@playwright/test";
import { expectAccessible } from "@suite/e2e";

// The local Worker stack in playwright.config.ts uses the admin token "local-admin".
test("the release console signs in with the admin token and shows both environments", async ({
	page,
}) => {
	await page.goto("/console/");
	await page.getByLabel("Admin token").fill("wrong");
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByRole("status")).toHaveText("The token was not accepted.");

	await page.getByLabel("Admin token").fill("local-admin");
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByRole("heading", { name: "Staging" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Production" })).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Promote staging to production now" }),
	).toBeVisible();
	await expectAccessible(page);

	await page.reload();
	await expect(page.getByRole("heading", { name: "Production" })).toBeVisible();
});
