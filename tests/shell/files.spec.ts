import { readFile } from "node:fs/promises";
import { addCloudFile, openTool, signIn, testFile } from "@openware/e2e";
import { expect, type Page, test } from "@playwright/test";
import { keepSample, openWorkingFiles, SAMPLE, sidebarOf } from "./helpers.ts";

const row = (page: Page, name: string) => page.getByRole("main").getByRole("row", { name });

test("a working file in Settings is deleted only after the user confirms", async ({ page }) => {
	await keepSample(page);
	const storage = await openWorkingFiles(page);
	const remove = storage.getByRole("button", { name: `Delete ${SAMPLE.path}` });
	const dialog = page.getByRole("dialog", { name: "Delete file" });

	await remove.click();
	await expect(dialog).not.toContainText("Request from");
	await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await expect(dialog).toBeHidden();
	await expect(remove).toBeVisible();

	await remove.click();
	await dialog.getByRole("button", { name: "Delete", exact: true }).click();
	await expect(storage.getByText("No app is using storage in this browser.")).toBeVisible();
});

test("signed out, Files asks to sign in and shows what is open", async ({ page }) => {
	await page.goto("/files");
	await expect(page.getByText("No files yet")).toBeVisible();
	const main = page.getByRole("main");
	await main.getByRole("button", { name: "Sign in" }).click();
	const dialog = page.getByRole("dialog", { name: "Sign in to Openware" });
	await expect(dialog.getByRole("button", { name: "Continue with Google" })).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(page).toHaveURL(/\/files$/);

	await openTool(page, "example");
	const address = page.url();
	await sidebarOf(page).getByRole("link", { name: "Files" }).click();
	await expect(row(page, "Example")).toContainText("Open, not saved");
	await row(page, "Example").getByRole("link").click();
	await expect(page).toHaveURL(address);
});

test.describe("signed in", () => {
	test.beforeEach(async ({ page }) => {
		await signIn(page, { name: "Files Tester" });
		await addCloudFile(page, testFile("plan.txt", "The plan", "text/plain"));
		await addCloudFile(page, testFile("budget.csv", "a,b\n1,2\n", "text/csv"));
	});

	test("documents and files are one list, newest first, that can be searched", async ({ page }) => {
		const example = await openTool(page, "example");
		const chooser = page.waitForEvent("filechooser");
		await example.getByRole("button", { name: "Open files" }).click();
		await (await chooser).setFiles(testFile("mix.txt", "Mix", "text/plain"));
		await expect(page.getByRole("banner").getByText("Saved", { exact: true })).toBeVisible();
		await page.goto("/files");
		const names = page.getByRole("main").locator(".file-name__label");
		await expect(names).toHaveText(["mix.txt", "budget.csv", "plan.txt"]);
		await expect(row(page, "plan.txt")).toContainText("TXT file");
		await expect(page.getByRole("progressbar", { name: "Cloud storage used" })).toBeVisible();

		await page.getByRole("searchbox", { name: "Search files" }).fill("csv");
		await expect(names).toHaveText(["budget.csv"]);
		await page.getByRole("searchbox", { name: "Search files" }).fill("nothing like it");
		await expect(page.getByText("No files match")).toBeVisible();
		await page.getByRole("searchbox", { name: "Search files" }).fill("example");
		await row(page, "mix.txt").getByRole("link").click();
		await expect(page).toHaveURL(/\/t\/example\?session=/);
	});

	test("a cloud file downloads with its name and contents", async ({ page }) => {
		await page.goto("/files");
		const download = page.waitForEvent("download");
		await page.getByRole("button", { name: "Download plan.txt" }).click();
		const file = await download;
		expect(file.suggestedFilename()).toBe("plan.txt");
		expect(await readFile(await file.path(), "utf8")).toBe("The plan");
	});

	test("a cloud file is deleted after the user confirms", async ({ page }) => {
		// The saved documents arrive while the question is open, and the list is made again.
		const asked = Promise.withResolvers<void>();
		await page.route("**/api/work-sessions", async (route) => {
			await asked.promise;
			await route.continue();
		});
		await page.goto("/files");
		await page.getByRole("button", { name: "Delete plan.txt" }).click();
		const dialog = page.getByRole("dialog", { name: "Delete plan.txt?" });
		await expect(dialog).toContainText("removed from your cloud storage");
		const listed = page.waitForResponse("**/api/work-sessions");
		asked.resolve();
		await listed;
		await dialog.getByRole("button", { name: "Delete", exact: true }).click();
		await expect(page.getByRole("button", { name: "Delete plan.txt" })).toHaveCount(0);
		await expect(page.getByRole("button", { name: "Delete budget.csv" })).toBeFocused();
	});
});
