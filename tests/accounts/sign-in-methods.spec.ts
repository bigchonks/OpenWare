import { expectAccessible } from "@openware/e2e";
import { expect, type Locator, type Page, test } from "@playwright/test";

// Email, password and Google sign-in against the stand-ins the stack serves with
// --identity-fixtures: a Google that asks for an address in a form, a mailbox that keeps what the
// email API was sent, and a breached-password list that holds "password123".
const FIXTURES = "http://127.0.0.1:4179";
const PASSWORD = "correct horse battery";

/** An address no other test or browser uses. */
function address(name: string): string {
	return `${name}-${test.info().project.name}-${Date.now()}@example.com`;
}

interface Mail {
	subject: string;
	text: string;
}

/** The emails sent to an address, once there are at least `count` of them. */
async function mailbox(page: Page, to: string, count = 1): Promise<Mail[]> {
	let mails: Mail[] = [];
	await expect(async () => {
		const response = await page.request.get(
			`${FIXTURES}/mail/messages?to=${encodeURIComponent(to)}`,
		);
		mails = await response.json();
		expect(mails.length).toBeGreaterThanOrEqual(count);
	}).toPass();
	return mails;
}

/** The code in the newest of at least `count` emails to an address. */
async function emailedCode(page: Page, to: string, count = 1): Promise<string> {
	const mails = await mailbox(page, to, count);
	return /\b(\d{6})\b/.exec(mails.at(-1)?.text ?? "")?.[1] ?? "";
}

/** The signed-in user's menu in the sidebar, named after them. */
const accountMenu = (page: Page, name: string) =>
	page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: `Account: ${name}` });

async function signOut(page: Page, name: string): Promise<void> {
	await accountMenu(page, name).click();
	await page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Sign out" })
		.click();
	await expect(
		page.getByRole("complementary", { name: "Sidebar" }).getByRole("button", { name: "Sign in" }),
	).toBeVisible();
}

/** Opens the sign-in dialog from the sidebar, on its view for a new account. */
async function openSignUp(page: Page): Promise<Locator> {
	await page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Sign in" })
		.click();
	const dialog = page.getByRole("dialog");
	await dialog.getByRole("button", { name: "Create an account" }).click();
	await expect(dialog.getByRole("heading", { name: "Create your account" })).toBeVisible();
	return dialog;
}

/**
 * Creates an account with an address and a password by the accounts API, and signs the page's
 * browser in to it. For tests of what comes after signing up.
 */
async function createAccount(page: Page, name: string, email: string): Promise<void> {
	const origin = new URL((await page.request.get("/api/me")).url()).origin;
	const post = async (path: string, data: unknown) => {
		const response = await page.request.post(path, { headers: { Origin: origin }, data });
		expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
		return response.json();
	};
	const details = { displayName: name, email, password: PASSWORD };
	const { codeId } = await post("/api/auth/email/sign-up", details);
	await post("/api/auth/email/verify", { codeId, code: await emailedCode(page, email) });
}

/** Presses Continue with Google and answers the stand-in's form in the window that opens. */
async function throughGoogle(
	page: Page,
	start: Locator,
	answer: { email: string; name?: string },
): Promise<void> {
	const [google] = await Promise.all([page.waitForEvent("popup"), start.click()]);
	await expect(google.getByRole("heading", { name: "Sign in with test Google" })).toBeVisible();
	const closed = google.waitForEvent("close");
	await google.getByLabel("Email").fill(answer.email);
	await google.getByLabel("Name").fill(answer.name ?? "");
	await google.getByRole("button", { name: "Continue" }).click();
	// The window closes itself once it has told the page how the sign-in went.
	await closed;
}

test("an account is created with an email address and a password, once the emailed code is typed", async ({
	page,
}) => {
	const email = address("ada");
	await page.goto("/apps");
	const dialog = await openSignUp(page);
	await expectAccessible(page);

	// A password from a known breach is turned down, next to its field.
	await dialog.getByLabel("Your name").fill("Ada Lovelace");
	await dialog.getByLabel("Email address").fill(email);
	const password = dialog.getByLabel("Password", { exact: true });
	await password.fill("password123");
	await dialog.getByRole("button", { name: "Create account", exact: true }).click();
	await expect(dialog.getByRole("alert")).toContainText("data breach");
	await expect(password).toHaveAttribute("aria-invalid", "true");

	await password.fill(PASSWORD);
	await dialog.getByRole("button", { name: "Create account", exact: true }).click();
	await expect(dialog.getByRole("heading", { name: "Check your email" })).toBeVisible();
	await expect(dialog.getByLabel("Code")).toBeFocused();
	await expect(dialog.getByText(`sent to ${email}`)).toBeVisible();
	await expectAccessible(page);
	const code = await emailedCode(page, email);
	await dialog.getByLabel("Code").fill(code === "000000" ? "111111" : "000000");
	await expect(dialog.getByRole("alert")).toHaveText("That code is not right");
	await dialog.getByLabel("Code").fill(code);

	await expect(dialog).toBeHidden();
	await expect(page).toHaveURL(/\/apps$/);
	await expect(page.getByText("Signed in as Ada Lovelace")).toBeVisible();
});

test("an email address and a password sign in, whatever the case of the address", async ({
	page,
}) => {
	const email = address("ada-returns");
	await createAccount(page, "Ada Returns", email);
	await page.context().clearCookies();
	await page.goto("/apps");
	await page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Sign in" })
		.click();
	const dialog = page.getByRole("dialog");
	await dialog.getByLabel("Email address").fill(email.toUpperCase());
	await dialog.getByLabel("Password", { exact: true }).fill("not the password");
	await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
	await expect(dialog.getByRole("alert")).toHaveText("Wrong email address or password");
	await dialog.getByLabel("Password", { exact: true }).fill(PASSWORD);
	await page.keyboard.press("Enter");
	await expect(dialog).toBeHidden();
	await expect(accountMenu(page, "Ada Returns")).toBeVisible();
	await signOut(page, "Ada Returns");
});

test("the Account page shows the address and changes the password", async ({ page }) => {
	const email = address("hedy");
	await createAccount(page, "Hedy", email);
	await page.goto("/account");
	const methods = page.getByRole("region", { name: "Sign-in methods" });
	await expect(methods.getByText(email)).toBeVisible();
	await expectAccessible(page);
	await methods.locator("#change-password").click();
	await methods.getByLabel("Current password").fill(PASSWORD);
	await methods.getByLabel("New password").fill("a brand new password");
	await expectAccessible(page);
	await methods.getByRole("button", { name: "Change password" }).click();
	await expect(page.getByText("Password changed")).toBeVisible();
	await expect(methods.locator("#change-password")).toBeFocused();
	const [, notice] = await mailbox(page, email, 2);
	expect(notice?.subject).toBe("Your Openware password was changed");
});

test("a forgotten password is reset with an emailed code", async ({ page }) => {
	const email = address("grace");
	await createAccount(page, "Grace", email);
	await page.context().clearCookies();
	await page.goto("/");

	await page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Sign in" })
		.click();
	const dialog = page.getByRole("dialog");
	await dialog.getByLabel("Email address").fill(email);
	await dialog.getByRole("button", { name: "Forgot password?" }).click();
	await expect(dialog.getByRole("heading", { name: "Reset your password" })).toBeVisible();
	await expect(dialog.getByLabel("Email address")).toHaveValue(email);
	await expect(dialog.getByLabel("Email address")).toBeFocused();
	await expectAccessible(page);
	await dialog.getByRole("button", { name: "Send code" }).click();

	await expect(dialog.getByRole("heading", { name: "Set a new password" })).toBeVisible();
	await expectAccessible(page);
	await dialog.getByLabel("Code").fill(await emailedCode(page, email, 2));
	await dialog.getByLabel("New password").fill("a brand new password");
	await dialog.getByRole("button", { name: "Set password and sign in" }).click();
	await expect(dialog).toBeHidden();
	await expect(accountMenu(page, "Grace")).toBeVisible();

	await signOut(page, "Grace");
	await page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Sign in" })
		.click();
	await dialog.getByLabel("Email address").fill(email);
	await dialog.getByLabel("Password", { exact: true }).fill(PASSWORD);
	await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
	await expect(dialog.getByRole("alert")).toHaveText("Wrong email address or password");
});

test("Google signs in from its own window, and the page behind stays", async ({ page }) => {
	const email = address("katherine");
	await page.goto("/files");
	await page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Sign in" })
		.click();
	const dialog = page.getByRole("dialog");
	await throughGoogle(page, dialog.getByRole("button", { name: "Continue with Google" }), {
		email,
		name: "Katherine Johnson",
	});
	await expect(dialog).toBeHidden();
	await expect(page).toHaveURL(/\/files$/);
	await expect(page.getByText("Signed in as Katherine Johnson")).toBeVisible();
	await expect(page.getByText("Nothing here yet")).toBeVisible();
});

test("a sign-in cancelled at Google leaves the dialog as it was", async ({ page }) => {
	await page.goto("/apps");
	await page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Sign in" })
		.click();
	const dialog = page.getByRole("dialog");
	const start = dialog.getByRole("button", { name: "Continue with Google" });
	const [google] = await Promise.all([page.waitForEvent("popup"), start.click()]);
	await expect(dialog.getByRole("status")).toHaveText("Continue in the Google window.");
	const closed = google.waitForEvent("close");
	await google.getByRole("button", { name: "Cancel" }).click();
	await closed;
	// Nothing went wrong, so there is nothing to explain: the wait ends and the dialog stays.
	await expect(dialog.getByRole("status")).toBeEmpty();
	await expect(dialog.getByRole("alert")).toBeHidden();
	await expect(dialog.getByRole("heading", { name: "Sign in to Openware" })).toBeVisible();
});

test("the Account page connects Google, and one Google account to one account only", async ({
	page,
}) => {
	const email = address("lise");
	await createAccount(page, "Lise", email);
	await page.goto("/account");
	const methods = page.getByRole("region", { name: "Sign-in methods" });
	await expect(methods.getByText("Not connected.")).toBeVisible();

	const google = address("lise-google");
	await throughGoogle(page, methods.getByRole("button", { name: "Connect" }), { email: google });
	await expect(methods.getByText(`Connected as ${google}.`)).toBeVisible();
	await expect(page).toHaveURL(/\/account$/);

	// A Google account that signs in to one Openware account connects to no other.
	await page.context().clearCookies();
	await createAccount(page, "Mallory", address("mallory"));
	await page.reload();
	await throughGoogle(page, methods.getByRole("button", { name: "Connect" }), { email: google });
	await expect(
		page.getByText("That Google account is connected to another Openware account"),
	).toBeVisible();
	await expect(methods.getByText("Not connected.")).toBeVisible();
});

test("Google joins the account that already uses its email address", async ({ page }) => {
	const email = address("mae");
	await createAccount(page, "Mae", email);
	await page.context().clearCookies();
	await page.goto("/");

	await page
		.getByRole("complementary", { name: "Sidebar" })
		.getByRole("button", { name: "Sign in" })
		.click();
	const dialog = page.getByRole("dialog");
	await throughGoogle(page, dialog.getByRole("button", { name: "Continue with Google" }), {
		email,
		name: "Somebody Else",
	});
	await expect(accountMenu(page, "Mae")).toBeVisible();
});
