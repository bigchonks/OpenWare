import { expectAccessible, openTool, signIn } from "@openware/e2e";
import { type Browser, expect, type Page, test } from "@playwright/test";

// The app is the Album fixture (tests/security/tools/album), whose documents have files in them.

const bar = (page: Page) => page.getByRole("banner");
const album = (page: Page) => page.frameLocator('iframe[data-tool="album"]');
const files = (page: Page) => album(page).getByRole("list", { name: "Files" });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Share Summer" });
const saved = (page: Page) => expect(bar(page).getByText("Saved", { exact: true })).toBeVisible();

/** Makes a document with a picture and opens its Share dialog. */
async function shareSummer(page: Page): Promise<void> {
	await openTool(page, "album");
	const share = bar(page).getByRole("button", { name: "Share" });
	await expect(share).toBeDisabled();
	const stored = page.waitForResponse(
		(response) => response.request().method() === "PUT" && /session-files/.test(response.url()),
	);
	await album(page).getByRole("button", { name: "Add a picture" }).click();
	await album(page).getByLabel("Text").fill("We went to the beach");
	await stored;
	await share.click();
	await expect(dialog(page)).toBeVisible();
}

const elsewhere = async (browser: Browser) => (await browser.newContext()).newPage();

test("a link opens a document for anyone, who can copy it but not change it", async ({
	page,
	browser,
}) => {
	test.slow();
	await signIn(page, { name: "Ada" });
	await shareSummer(page);
	await expectAccessible(page);
	await dialog(page).getByRole("button", { name: "Create link" }).click();
	const field = dialog(page).getByLabel("Link to the document");
	await expect(field).toHaveValue(/\/t\/album\?session=[0-9a-f-]{36}&shared=[\w-]{43}$/);
	await expect(dialog(page).getByRole("button", { name: "Copy link" })).toBeFocused();
	await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
	await dialog(page).getByRole("button", { name: "Copy link" }).click();
	await expect(dialog(page).getByRole("button", { name: "Copied" })).toBeVisible();
	const link = await page.evaluate(() => navigator.clipboard.readText());
	expect(link).toBe(await field.inputValue());
	await expectAccessible(page);

	const visitor = await elsewhere(browser);
	const changes: string[] = [];
	visitor.on("request", (request) => {
		if (request.method() !== "GET" && /session/.test(request.url())) changes.push(request.url());
	});
	await visitor.goto(link);
	await expect(files(visitor)).toHaveText("beach.png: 5000 bytes");
	await expect(album(visitor).getByLabel("Text")).toHaveValue("We went to the beach");
	const viewing = bar(visitor).getByText("View only");
	await expect(viewing).toHaveAttribute("title", /^Ada shares this document with you/);
	await expect(bar(visitor).getByRole("button", { name: "Share" })).toBeHidden();
	await album(visitor).getByLabel("Text").fill("I was never there");
	await visitor.waitForTimeout(2500);
	expect(changes).toEqual([]);
	await visitor.reload();
	await expect(album(visitor).getByLabel("Text")).toHaveValue("We went to the beach");
	await expectAccessible(visitor);

	// A copy is the visitor's own, made after signing in, with what they changed.
	await signIn(visitor, { name: "Grace" });
	await expect(viewing).toBeVisible();
	await expect(album(visitor).getByLabel("Text")).toHaveValue("We went to the beach");
	await album(visitor).getByLabel("Text").fill("We all went to the beach");
	await bar(visitor).getByRole("button", { name: "Save a copy" }).click();
	await expect(visitor).not.toHaveURL(/shared=/);
	await expect(bar(visitor).getByRole("button", { name: "Share" })).toBeEnabled();
	await saved(visitor);
	await visitor.reload();
	await expect(files(visitor)).toHaveText("beach.png: 5000 bytes");
	await expect(album(visitor).getByLabel("Text")).toHaveValue("We all went to the beach");

	await dialog(page).getByRole("button", { name: "Turn off link" }).click();
	await expect(dialog(page).getByRole("status")).toHaveText("The link no longer works.");
	await dialog(page).getByRole("button", { name: "Done" }).click();
	await expect(album(page).getByLabel("Text")).toHaveValue("We went to the beach");
	const late = await elsewhere(browser);
	await late.goto(link);
	await expect(late.getByRole("heading", { name: "You cannot open this document" })).toBeVisible();
	await expectAccessible(late);
});

test("an invited person signs in and finds the document on their Files page", async ({
	page,
	browser,
}) => {
	test.slow();
	const grace = await elsewhere(browser);
	const { email } = await signIn(grace, { name: "Grace" });
	await signIn(page, { name: "Ada" });
	await shareSummer(page);
	const field = dialog(page).getByLabel("Invite by email");
	await expect(field).toBeFocused();
	await field.fill(email);
	await page.keyboard.press("Enter");
	await expect(dialog(page).getByRole("status")).toContainText(`${email} can view it now`);
	await expect(field).toHaveValue("");
	await expect(field).toBeFocused();
	const people = dialog(page).getByRole("list", { name: "People invited" });
	await expect(people.getByRole("listitem")).toHaveCount(1);
	await expectAccessible(page);
	const address = page.url();
	await dialog(page).getByRole("button", { name: "Done" }).click();

	const stranger = await elsewhere(browser);
	await stranger.goto(`${address}&shared=invite`);
	await expect(
		stranger.getByRole("heading", { name: "Sign in to open this document" }),
	).toBeVisible();
	await signIn(stranger, { name: "Eve" });
	await expect(stranger.getByText(/It is not shared with .*@example\.com/)).toBeVisible();

	await grace.goto("/files");
	const shared = grace.getByRole("region", { name: "Shared with me" });
	await expect(shared.getByRole("row", { name: /Summer/ })).toContainText("Ada");
	await expectAccessible(grace);
	await shared.getByRole("link", { name: /^Summer/ }).click();
	await expect(files(grace)).toHaveText("beach.png: 5000 bytes");
	await expect(bar(grace).getByText("View only")).toBeVisible();

	// The owner's list says it is shared, and has the way to change that.
	await page.goto("/files");
	const documents = page.getByRole("region", { name: "Documents" });
	await expect(documents.getByRole("row", { name: /Summer/ })).toContainText("Shared");
	await documents.getByRole("button", { name: "Share Summer" }).click();
	await dialog(page)
		.getByRole("button", { name: `Remove ${email}` })
		.click();
	await expect(dialog(page).getByRole("status")).toHaveText(`${email} can no longer open it.`);
	await dialog(page).getByRole("button", { name: "Done" }).click();
	await expect(documents.getByRole("row", { name: /Summer/ })).not.toContainText("· Shared");
	await grace.goto("/files");
	await expect(grace.getByRole("heading", { name: "Files", exact: true })).toBeVisible();
	await expect(shared).toBeHidden();
});

test("sharing works on a phone, signing in on the way", async ({ page, browser }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await openTool(page, "album");
	await album(page).getByLabel("Text").fill("Hello");
	const share = bar(page).getByRole("button", { name: "Share" });
	await share.click();
	await expect(page.getByRole("dialog", { name: "Sign in to Openware" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(dialog(page)).toBeHidden();
	await signIn(page, { name: "Ada" });
	await album(page).getByLabel("Text").fill("Hello again");
	await share.click();
	await dialog(page).getByRole("button", { name: "Create link" }).click();
	await expect(dialog(page).getByLabel("Link to the document")).toBeVisible();
	const sideways = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	expect(sideways).toBe(0);
	await expectAccessible(page);

	// Another person's document says so beside its name, clear of the buttons.
	const link = await dialog(page).getByLabel("Link to the document").inputValue();
	const visitor = await elsewhere(browser);
	await visitor.setViewportSize({ width: 360, height: 740 });
	await visitor.goto(link);
	const said = await bar(visitor).getByText("View only").boundingBox();
	const copy = await bar(visitor).getByRole("button", { name: "Save a copy" }).boundingBox();
	expect((said?.x ?? 0) + (said?.width ?? 0)).toBeLessThanOrEqual(copy?.x ?? 0);
});
