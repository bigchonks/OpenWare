import { expectAccessible } from "@openware/e2e";
import { expect, type Page, test } from "@playwright/test";

// Passkeys need an authenticator. Chromium provides a virtual one through the DevTools protocol;
// Firefox and WebKit have no equivalent, so these tests run in Chromium only.
test.skip(
	({ browserName }) => browserName !== "chromium",
	"virtual authenticator is Chromium only",
);

async function withPasskeys(page: Page): Promise<void> {
	const session = await page.context().newCDPSession(page);
	await session.send("WebAuthn.enable");
	await session.send("WebAuthn.addVirtualAuthenticator", {
		options: {
			protocol: "ctap2",
			transport: "internal",
			hasResidentKey: true,
			hasUserVerification: true,
			isUserVerified: true,
			automaticPresenceSimulation: true,
		},
	});
}

/** Creates a passkey account on the Account page, whose panel opens on signing in. */
async function signUp(page: Page, name: string): Promise<string[]> {
	await page.goto("/account");
	await page.getByRole("button", { name: "Create an account" }).click();
	await page.getByRole("button", { name: "Use a passkey instead" }).click();
	await expect(page.getByLabel("Your name")).toBeFocused();
	await page.getByLabel("Your name").fill(name);
	await page.getByRole("button", { name: "Create account", exact: true }).click();
	// The codes are shown once, so their heading takes focus and a screen reader announces them.
	await expect(page.getByRole("heading", { name: "Save your recovery codes" })).toBeFocused();
	const codes = await page.locator(".recovery-codes li").allTextContents();
	await page.getByRole("button", { name: "I have saved them" }).click();
	return codes;
}

/** The page heading, which takes focus when signing in or out replaces the card that had it. */
const pageHeading = (page: Page) =>
	page.getByRole("heading", { name: "Account", exact: true, level: 1 });

/** The signed-in user's menu in the sidebar, named after them. */
const accountMenu = (page: Page, name: string) =>
	page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: `Account: ${name}` });

async function signInWithCode(page: Page, code: string): Promise<void> {
	await page.getByRole("button", { name: "Use a recovery code" }).click();
	await page.getByLabel("Recovery code", { exact: true }).fill(code);
	await page.getByRole("button", { name: "Sign in with a recovery code" }).click();
}

test("a passkey account signs up, signs out and signs back in", async ({ page }) => {
	await withPasskeys(page);
	const codes = await signUp(page, "Ada");
	expect(codes).toHaveLength(10);
	await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
	await expect(pageHeading(page)).toBeFocused();
	await expect(page.getByRole("main").getByText("Free plan")).toBeVisible();
	await expect(accountMenu(page, "Ada")).toBeVisible();
	await expectAccessible(page);

	await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
	await expect(page.getByRole("button", { name: "Sign in with a passkey" })).toBeVisible();
	await expect(pageHeading(page)).toBeFocused();
	await expectAccessible(page);

	// On the Account page the sidebar's Sign in leads to the panel already there.
	await page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Sign in" })
		.click();
	await expect(page.getByRole("button", { name: "Continue with Google" })).toBeFocused();
	await expect(page.getByRole("dialog")).toBeHidden();
	await page.keyboard.press("Tab");
	await expect(page.getByRole("button", { name: "Sign in with a passkey" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
	await page.reload();
	await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
});

test("an account is created and used from a dialog, without leaving the page", async ({ page }) => {
	await withPasskeys(page);
	await page.goto("/files");
	await page.getByRole("button", { name: "Create free account" }).click();
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("button", { name: "Use a passkey instead" }).click();
	await dialog.getByLabel("Your name").fill("Grace Hopper");
	await expectAccessible(page);
	await dialog.getByRole("button", { name: "Create account", exact: true }).click();

	// The codes are shown once: Escape and the backdrop leave them on screen.
	const codes = page.getByRole("dialog", { name: "Save your recovery codes" });
	await expect(codes.locator(".recovery-codes li")).toHaveCount(10);
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await page.mouse.click(5, 5);
	await expect(codes).toBeVisible();
	await expectAccessible(page);
	await codes.getByRole("button", { name: "I have saved them" }).click();

	await expect(dialog).toBeHidden();
	await expect(page).toHaveURL(/\/files$/);
	await expect(page.getByText("Signed in as Grace Hopper")).toBeVisible();
	await expect(page.getByText("No files yet")).toBeVisible();

	// The sidebar's menu signs out from any page, and the page follows.
	await accountMenu(page, "Grace Hopper").click();
	await expectAccessible(page);
	await page.keyboard.press("Escape");
	await expect(accountMenu(page, "Grace Hopper")).toBeFocused();
	await accountMenu(page, "Grace Hopper").click();
	await page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Sign out" })
		.click();
	await expect(page.getByText(/^Sign in to see the files in your account/)).toBeVisible();

	await page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Sign in" })
		.click();
	await page.getByRole("dialog").getByRole("button", { name: "Sign in with a passkey" }).click();
	await expect(page.getByText("No files yet")).toBeVisible();
	await expect(page).toHaveURL(/\/files$/);
});

test("signing in or out in one tab shows in the other", async ({ page, context }) => {
	await withPasskeys(page);
	await signUp(page, "Katherine");
	const other = await context.newPage();
	await other.goto("/files");
	await expect(accountMenu(other, "Katherine")).toBeVisible();

	await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
	await expect(other.getByText(/^Sign in to see the files in your account/)).toBeVisible();

	await page.getByRole("button", { name: "Sign in with a passkey" }).click();
	await expect(accountMenu(other, "Katherine")).toBeVisible();
});

test("a recovery code signs in once without a passkey", async ({ page, browser }) => {
	await withPasskeys(page);
	const [code = ""] = await signUp(page, "Grace");

	const elsewhere = await (await browser.newContext()).newPage();
	await elsewhere.goto("/account");
	await signInWithCode(elsewhere, code);
	await expect(elsewhere.getByRole("heading", { name: "Grace" })).toBeVisible();
	await expect(elsewhere.getByText("9 of 10 unused")).toBeVisible();

	await elsewhere.getByRole("main").getByRole("button", { name: "Sign out" }).click();
	await expect(elsewhere.getByRole("button", { name: "Sign in with a passkey" })).toBeVisible();
	await signInWithCode(elsewhere, code);
	await expect(elsewhere.getByRole("alert")).toHaveText("That code does not work");
});
