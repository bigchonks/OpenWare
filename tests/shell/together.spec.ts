import { expectAccessible, openTool, signIn } from "@openware/e2e";
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";

// The app is the Example, whose notes several people can write at once.

const bar = (page: Page) => page.getByRole("banner");
const app = (page: Page) => page.frameLocator('iframe[data-tool="example"]');
const notes = (page: Page) => app(page).getByRole("textbox", { name: "Notes" });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Share Example" });
const here = (page: Page, names: string) =>
	expect(bar(page).getByRole("list", { name: `Also here: ${names}`, exact: true })).toBeVisible();
const saved = (page: Page) => expect(bar(page).getByText("Saved", { exact: true })).toBeVisible();
const elsewhere = async (browser: Browser) => (await browser.newContext()).newPage();

/** Types at the end of the notes, a letter at a time. */
async function add(page: Page, text: string): Promise<void> {
	await notes(page).press("End");
	await notes(page).pressSequentially(text, { delay: 20 });
}

test("people write one document together and each undoes only their own work", async ({
	page,
	browser,
}) => {
	test.slow();
	const grace = await elsewhere(browser);
	const { email } = await signIn(grace, { name: "Grace" });
	await signIn(page, { name: "Ada" });
	await openTool(page, "example");
	await notes(page).fill("eggs milk");
	await bar(page).getByRole("button", { name: "Share" }).click();
	await dialog(page).getByLabel("Invite by email").fill(email);
	await expect(dialog(page).getByLabel("What they can do")).toHaveValue("edit");
	await expectAccessible(page);
	await page.keyboard.press("Enter");
	await expect(dialog(page).getByRole("status")).toContainText(`${email} can edit it now`);
	await dialog(page).getByRole("button", { name: "Create link" }).click();
	const link = await dialog(page).getByLabel("Link to the document").inputValue();
	await dialog(page).getByRole("button", { name: "Done" }).click();

	await grace.goto("/files");
	await grace
		.getByRole("region", { name: "Shared with me" })
		.getByRole("link", { name: /^Example/ })
		.click();
	await expect(notes(grace)).toHaveValue("eggs milk");
	await here(grace, "Ada");
	await here(page, "Grace");
	await expect(bar(grace).getByText("View only")).toBeHidden();
	await expectAccessible(grace);

	// Each sees the other in the notes, in the colour of the initials in the bar.
	const frame = (page: Page) => app(page).locator(".other-frame");
	await notes(page).focus();
	await expect(frame(grace)).toHaveText("Ada");
	await expect(frame(page)).toBeHidden();
	await notes(grace).focus();
	await expect(frame(page)).toHaveText("Grace");
	const colourOf = (within: Locator) =>
		within.evaluate((element) => getComputedStyle(element).getPropertyValue("--person").trim());
	const [ada, graces] = [await colourOf(frame(grace)), await colourOf(frame(page))];
	expect(ada).not.toBe(graces);
	expect(await colourOf(bar(grace).locator(".bar-people__one"))).toBe(ada);
	expect(await colourOf(bar(page).locator(".bar-people__one"))).toBe(graces);
	await expectAccessible(grace);

	// Both write at the same moment.
	await notes(grace).press("Home");
	await Promise.all([
		add(page, " tea from Ada"),
		notes(grace).pressSequentially("bread from Grace ", { delay: 20 }),
	]);
	const both = "bread from Grace eggs milk tea from Ada";
	await expect(notes(page)).toHaveValue(both);
	await expect(notes(grace)).toHaveValue(both);
	await saved(page);
	await saved(grace);

	const undo = app(page).getByRole("button", { name: "Undo" });
	while (await undo.isEnabled()) await undo.click();
	await expect(notes(page)).toHaveValue("bread from Grace ");
	await expect(notes(grace)).toHaveValue("bread from Grace ");

	// A guest with the link sees it change and cannot.
	const guest = await elsewhere(browser);
	await guest.goto(link);
	await expect(notes(guest)).toHaveValue("bread from Grace ");
	await expect(bar(guest).getByText("View only")).toBeVisible();
	await here(guest, "Ada, Grace");
	await here(page, "Grace, Guest (viewing)");
	await expect(frame(guest)).toHaveText("Grace");
	await notes(guest).fill("nobody else sees this");
	await expect(frame(grace)).toHaveCount(0);
	await add(grace, "and more");
	await expect(notes(page)).toHaveValue("bread from Grace and more");
	await expect(notes(guest)).toHaveValue("bread from Grace and more");
	await guest.close();

	// Everyone leaves, and the document is as they left it.
	await saved(grace);
	await grace.reload();
	await expect(notes(grace)).toHaveValue("bread from Grace and more");
	await page.reload();
	await expect(notes(page)).toHaveValue("bread from Grace and more");
	await here(page, "Grace");
});

test("the owner says who can edit while they are in the document", async ({ page, browser }) => {
	test.slow();
	const grace = await elsewhere(browser);
	const { email } = await signIn(grace, { name: "Grace" });
	await signIn(page, { name: "Ada" });
	await openTool(page, "example");
	await notes(page).fill("plan");
	await bar(page).getByRole("button", { name: "Share" }).click();
	await dialog(page).getByLabel("Invite by email").fill(email);
	await page.keyboard.press("Enter");
	await expect(dialog(page).getByRole("status")).toContainText("can edit it now");
	const address = page.url();
	await grace.goto(`${address}&shared=invite`);
	await saved(grace);

	await dialog(page).getByLabel(`What ${email} can do`).selectOption("view");
	await expect(bar(grace).getByText("View only")).toBeVisible();
	await dialog(page).getByRole("button", { name: "Done" }).click();
	await add(page, " A");
	await expect(notes(grace)).toHaveValue("plan A");
	await add(grace, " never");
	await add(page, "B");
	await expect(notes(grace)).toHaveValue("plan AB");
	await expect(notes(page)).toHaveValue("plan AB");

	await bar(page).getByRole("button", { name: "Share" }).click();
	await dialog(page)
		.getByRole("button", { name: `Remove ${email}` })
		.click();
	await expect(grace.getByText("Example is no longer shared with you.")).toBeVisible();
	await dialog(page).getByRole("button", { name: "Done" }).click();
	await expect(bar(page).getByRole("list")).toBeHidden();

	// Alone again, the owner's work is saved as before.
	await add(page, " alone");
	await saved(page);
	await page.reload();
	await expect(notes(page)).toHaveValue("plan AB alone");
});
