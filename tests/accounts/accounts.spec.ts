import { expectAccessible, type SignedInUser, signIn } from "@openware/e2e";
import { expect, type Locator, type Page, test } from "@playwright/test";

const sidebar = (page: Page) => page.getByRole("complementary", { name: "Sidebar" });

/** The signed-in user's menu in the sidebar, named after them. */
const accountMenu = (page: Page, name: string) =>
	sidebar(page).getByRole("button", { name: `Account: ${name}` });

/** The page heading, which takes focus when signing in or out replaces the card that had it. */
const pageHeading = (page: Page) =>
	page.getByRole("heading", { name: "Account", exact: true, level: 1 });

/** Signs in to an account in the sign-in panel that `within` holds. */
async function enter(within: Locator, user: SignedInUser): Promise<void> {
	await within.getByLabel("Email address").fill(user.email);
	await within.getByLabel("Password", { exact: true }).fill(user.password);
	await within.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("the Account page shows the account, and signs out and back in", async ({ page }) => {
	const user = await signIn(page, { name: "Ada" });
	await page.goto("/account");
	const main = page.getByRole("main");
	await expect(main.getByRole("heading", { name: "Ada" })).toBeVisible();
	await expect(main.getByText("Free plan")).toBeVisible();
	const credits = page.getByRole("region", { name: "Credits" });
	await expect(credits).toContainText("500 of 500 left this month");
	await expect(credits).toContainText("New credits on");
	await expectAccessible(page);

	await main.getByRole("button", { name: "Sign out", exact: true }).click();
	await expect(main.getByRole("button", { name: "Create an account" })).toBeVisible();
	await expect(pageHeading(page)).toBeFocused();
	await expectAccessible(page);

	// On the Account page the sidebar's Sign in leads to the panel already there.
	await sidebar(page).getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByRole("button", { name: "Continue with Google" })).toBeFocused();
	await expect(page.getByRole("dialog")).toBeHidden();
	await enter(main, user);
	await expect(main.getByRole("heading", { name: "Ada" })).toBeVisible();
	await expect(pageHeading(page)).toBeFocused();
	await page.reload();
	await expect(main.getByRole("heading", { name: "Ada" })).toBeVisible();
});

test("signing in from a dialog leaves the page where it was", async ({ page }) => {
	const user = await signIn(page, { name: "Grace Hopper" });
	await page.goto("/files");
	await expect(page.getByText("No files yet")).toBeVisible();

	// The sidebar's menu signs out from any page, and the page follows.
	await accountMenu(page, "Grace Hopper").click();
	await expectAccessible(page);
	await page.keyboard.press("Escape");
	await expect(accountMenu(page, "Grace Hopper")).toBeFocused();
	await accountMenu(page, "Grace Hopper").click();
	await sidebar(page).getByRole("button", { name: "Sign out" }).click();
	await expect(page.getByText(/^Sign in to see the files in your account/)).toBeVisible();

	await sidebar(page).getByRole("button", { name: "Sign in" }).click();
	await enter(page.getByRole("dialog"), user);
	await expect(page.getByRole("dialog")).toBeHidden();
	await expect(page.getByText("Signed in as Grace Hopper")).toBeVisible();
	await expect(page.getByText("No files yet")).toBeVisible();
	await expect(page).toHaveURL(/\/files$/);
});

test("signing in or out in one tab shows in the other", async ({ page, context }) => {
	const user = await signIn(page, { name: "Katherine" });
	await page.goto("/account");
	const other = await context.newPage();
	await other.goto("/files");
	await expect(accountMenu(other, "Katherine")).toBeVisible();

	await page.getByRole("main").getByRole("button", { name: "Sign out", exact: true }).click();
	await expect(other.getByText(/^Sign in to see the files in your account/)).toBeVisible();

	await enter(page.getByRole("main"), user);
	await expect(accountMenu(other, "Katherine")).toBeVisible();
});
