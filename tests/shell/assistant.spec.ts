import { readFile } from "node:fs/promises";
import { expectAccessible, openTool, signIn, testFile } from "@openware/e2e";
import { expect, type Page, test } from "@playwright/test";
import { sidebarOf } from "./helpers.ts";

// The model is the stand-in of services/accounts/src/local/model-fixture.ts, and the app it works in
// is the Notes fixture (tests/security/tools/notes).

const RELEASES = "http://127.0.0.1:4176";
const SETTINGS = {
	api: "openai",
	url: "http://127.0.0.1:4179/model",
	model: "test-model",
	api_key: "test-model-key",
	settings: {},
	prices: { input: 3, cached: 0.06, output: 12 },
};

test.beforeAll(async ({ request }) => {
	const saved = await request.put(`${RELEASES}/admin/assistant`, {
		headers: { Authorization: "Bearer local-admin" },
		data: SETTINGS,
	});
	expect(await saved.text()).toContain('"configured":true');
});

const message = (page: Page) => page.getByLabel("Message to the assistant");
const accountButton = (page: Page) => sidebarOf(page).getByRole("button", { name: /^Account: / });
const panel = (page: Page) => page.getByRole("complementary", { name: "Assistant" });
const note = (page: Page) =>
	page
		.frameLocator('.workspace__session[data-shown] iframe[data-tool="notes"]')
		.getByRole("textbox", { name: "Note" });

async function ask(page: Page, text: string): Promise<void> {
	await message(page).fill(text);
	await message(page).press("Enter");
}

test("a question on Home is answered there, and a reload keeps it", async ({ page }) => {
	await signIn(page, { name: "Asker" });
	await page.goto("/");
	await ask(page, "What is a WAV file?");
	const talk = page.getByRole("list", { name: "Conversation" });
	await expect(talk).toContainText("You said: what is a wav file?");
	await expect(accountButton(page)).toHaveAttribute("title", /^497 of 500 credits left\n/);
	await expect(page.getByText(/credits left/)).toHaveCount(0);
	await expectAccessible(page);
	await page.reload();
	await expect(talk).toContainText("You said: what is a wav file?");
	await page.getByRole("button", { name: "New conversation" }).click();
	await expect(page.getByRole("heading", { name: "What do you want to make?" })).toBeVisible();
});

test("a request on Home opens the app, does the work and goes on beside it", async ({ page }) => {
	test.slow();
	await signIn(page, { name: "Maker" });
	await page.goto("/");
	await ask(page, "I need a document with a paragraph about snakes");
	await expect(page).toHaveURL(/\/t\/notes\?session=/);
	await expect(note(page)).toHaveValue("Snakes are legless reptiles.");
	await expect(panel(page)).toContainText("I wrote a note about snakes.");
	await expect(message(page)).toBeFocused();
	await expectAccessible(page);

	// It made the note, so it clears it without asking.
	await ask(page, "Now clear it");
	await expect(panel(page)).toContainText("Cleared.");
	await expect(note(page)).toHaveValue("");

	// Home starts afresh.
	await sidebarOf(page).getByRole("link", { name: "Home" }).click();
	await expect(page.getByRole("heading", { name: "What do you want to make?" })).toBeVisible();
});

test("in the person's own document it asks before it removes anything", async ({ page }) => {
	test.slow();
	await signIn(page, { name: "Owner" });
	await openTool(page, "notes");
	await note(page).fill("My own words");
	await page.getByRole("banner").getByRole("button", { name: "Assistant" }).click();
	await ask(page, "Please clear this");
	const question = panel(page).getByRole("group", {
		name: "Remove or replace content in “Notes”?",
	});
	await expect(question.getByRole("button", { name: "Allow", exact: true })).toBeFocused();
	await expectAccessible(page);
	await question.getByRole("button", { name: "Don't allow" }).click();
	await expect(panel(page)).toContainText("I left the note as it is.");
	await expect(note(page)).toHaveValue("My own words");

	await ask(page, "Clear it after all");
	await question.last().getByRole("button", { name: "Allow", exact: true }).click();
	await expect(panel(page)).toContainText("Cleared.");
	await expect(note(page)).toHaveValue("");
});

test("it saves the document as a download", async ({ page }) => {
	await signIn(page, { name: "Saver" });
	await openTool(page, "notes");
	await note(page).fill("Keep this");
	await page.getByRole("banner").getByRole("button", { name: "Assistant" }).click();
	const download = page.waitForEvent("download");
	await ask(page, "download it");
	const file = await download;
	expect(file.suggestedFilename()).toBe("note.txt");
	expect(await readFile(await file.path(), "utf8")).toBe("Keep this");
});

test("signed out, a request waits for the person to sign in", async ({ page }) => {
	await page.goto("/");
	await ask(page, "Hello");
	const dialog = page.getByRole("dialog", { name: "Sign in to Openware" });
	await expect(dialog).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(message(page)).toHaveValue("Hello");
	await expect(page.getByRole("list", { name: "Conversation" })).toHaveCount(0);
});

test("files are attached and taken off again, and used up credits are said", async ({ page }) => {
	await signIn(page, { name: "Limited" });
	await page.route("**/api/assistant", (route) =>
		route.fulfill({
			status: 429,
			json: { error: { code: "OUT_OF_CREDITS", message: "You get new ones on 24 January" } },
		}),
	);
	await page.goto("/");
	const chooser = page.waitForEvent("filechooser");
	await page.getByRole("button", { name: "Attach files" }).click();
	await (await chooser).setFiles([
		testFile("a.txt", "A", "text/plain"),
		testFile("b.txt", "B", "text/plain"),
	]);
	await page.getByRole("button", { name: "Remove a.txt" }).click();
	await expect(page.getByRole("list", { name: "Attached files" })).toHaveText("b.txt");
	await ask(page, "Read it");
	await expect(page.getByRole("alert")).toHaveText("You get new ones on 24 January.");
	await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("without credits, the field says when new ones come", async ({ page }) => {
	await signIn(page, { name: "Spender" });
	await page.route("**/api/me", async (route) => {
		const response = await route.fetch();
		const me = await response.json();
		await route.fulfill({ response, json: { ...me, credits: { ...me.credits, left: 0 } } });
	});
	await page.goto("/");
	await expect(message(page)).toBeDisabled();
	await expect(message(page)).toHaveAttribute("placeholder", /^You have no credits left until /);
	await expect(accountButton(page)).toHaveAttribute("title", /^0 of 500 credits left\n/);
	await expect(accountButton(page).locator(".credits-ring")).toHaveAttribute("data-tone", "danger");
	await expect(page.getByRole("list", { name: "Ideas" })).toHaveCount(0);
	await expectAccessible(page);
});

test("while the owner has it off, the field says so", async ({ page }) => {
	await page.route("**/api/me", async (route) => {
		const response = await route.fetch();
		await route.fulfill({ response, json: { ...(await response.json()), assistant: false } });
	});
	await page.goto("/");
	await expect(message(page)).toBeDisabled();
	await expect(message(page)).toHaveAttribute(
		"placeholder",
		"The assistant is not switched on yet",
	);
	await expect(page.getByRole("list", { name: "Ideas" })).toHaveCount(0);
});
