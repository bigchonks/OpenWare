import { expect, type Page, test } from "@playwright/test";
import { expectAccessible } from "@suite/e2e";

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

async function signUp(page: Page, name: string): Promise<string[]> {
	await page.goto("/account");
	await page.getByLabel("Your name").fill(name);
	await page.getByRole("button", { name: "Create account with a passkey" }).click();
	await expect(page.getByRole("heading", { name: "Save your recovery codes" })).toBeVisible();
	const codes = await page.locator(".recovery-codes li").allTextContents();
	await page.getByRole("button", { name: "I have saved them" }).click();
	return codes;
}

/** Recovery code sign-in sits in the collapsed "Lost your passkeys?" section. */
async function signInWithCode(page: Page, code: string): Promise<void> {
	await page.getByRole("button", { name: "Lost your passkeys?" }).click();
	await page.getByLabel("Recovery code", { exact: true }).fill(code);
	await page.getByRole("button", { name: "Sign in with a recovery code" }).click();
}

test("a passkey account signs up, signs out and signs back in", async ({ page }) => {
	await withPasskeys(page);
	const codes = await signUp(page, "Ada");
	expect(codes).toHaveLength(10);
	await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
	await expect(page.getByText("Free plan")).toBeVisible();
	await expect(page.getByRole("banner").getByRole("link", { name: "Account" })).toBeVisible();
	await expectAccessible(page);

	await page.getByRole("button", { name: "Sign out" }).click();
	await expect(page.getByRole("button", { name: "Sign in with a passkey" })).toBeVisible();
	await expectAccessible(page);

	await page.getByRole("button", { name: "Sign in with a passkey" }).click();
	await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
	await page.reload();
	await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
});

test("a recovery code signs in once without a passkey", async ({ page, browser }) => {
	await withPasskeys(page);
	const [code = ""] = await signUp(page, "Grace");

	const elsewhere = await (await browser.newContext()).newPage();
	await elsewhere.goto("/account");
	await signInWithCode(elsewhere, code);
	await expect(elsewhere.getByRole("heading", { name: "Grace" })).toBeVisible();
	await expect(elsewhere.getByText("9 of 10 unused")).toBeVisible();

	await elsewhere.getByRole("button", { name: "Sign out" }).click();
	await expect(elsewhere.getByRole("button", { name: "Sign in with a passkey" })).toBeVisible();
	await signInWithCode(elsewhere, code);
	await expect(elsewhere.getByRole("alert")).toHaveText("That code does not work");
});
