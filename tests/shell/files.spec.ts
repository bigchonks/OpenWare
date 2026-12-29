import { readFile } from "node:fs/promises";
import {
	addCloudFile,
	expectAccessible,
	openFromDevice,
	openTool,
	signIn,
	testFile,
} from "@openware/e2e";
import { expect, type Page, test } from "@playwright/test";
import { keepSample, openWorkingFiles, SAMPLE, sidebarOf, toast } from "./helpers.ts";

/** A picture of one dot. */
const PIXEL = [
	...Buffer.from(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIwDiqEAAkGgX/dXx5VQAAAABJRU5ErkJggg==",
		"base64",
	),
];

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

	const cloud = (page: Page) => page.getByRole("region", { name: "Cloud files" });
	const names = (page: Page) => cloud(page).locator(".file-name__label");
	/** Chooses an item of a row's menu. */
	async function choose(page: Page, name: string, item: string): Promise<void> {
		await cloud(page)
			.getByRole("button", { name: `More for ${name}` })
			.click();
		await cloud(page).getByRole("button", { name: item, exact: true }).click();
	}

	test("documents and cloud files are apart, and one search finds both", async ({ page }) => {
		const example = await openTool(page, "example");
		const mix = testFile("mix.txt", "Mix", "text/plain");
		await openFromDevice(page, example.getByRole("button", { name: "Open files" }), mix);
		await expect(page.getByRole("banner").getByText("Saved", { exact: true })).toBeVisible();
		await page.goto("/files");
		const documents = page.getByRole("region", { name: "Documents" });
		await expect(documents.locator(".file-name__label")).toHaveText(["mix.txt"]);
		await expect(names(page)).toHaveText(["budget.csv", "plan.txt"]);
		await expect(page.getByRole("progressbar", { name: "Cloud storage used" })).toBeVisible();

		const search = page.getByRole("searchbox", { name: "Search files" });
		await search.fill("csv");
		await expect(names(page)).toHaveText(["budget.csv"]);
		await expect(documents).toHaveCount(0);
		await search.fill("nothing like it");
		await expect(page.getByText("No files match")).toBeVisible();
		await search.fill("example");
		await row(page, "mix.txt").getByRole("link").click();
		await expect(page).toHaveURL(/\/t\/example\?session=/);
	});

	test("a cloud file downloads with its name and contents", async ({ page }) => {
		await page.goto("/files");
		const download = page.waitForEvent("download");
		await choose(page, "plan.txt", "Download");
		const file = await download;
		expect(file.suggestedFilename()).toBe("plan.txt");
		expect(await readFile(await file.path(), "utf8")).toBe("The plan");
	});

	test("a cloud file is renamed, and deleted after the user confirms", async ({ page }) => {
		await page.goto("/files");
		await choose(page, "plan.txt", "Rename");
		const rename = page.getByRole("dialog", { name: "Rename file" });
		await expect(rename.getByLabel("New name")).toBeFocused();
		await rename.getByLabel("New name").fill("final plan.txt");
		await page.keyboard.press("Enter");
		await expect(names(page)).toHaveText(["budget.csv", "final plan.txt"]);
		await expect(page.getByRole("button", { name: "More for final plan.txt" })).toBeFocused();

		await choose(page, "final plan.txt", "Delete");
		const dialog = page.getByRole("dialog", { name: "Delete final plan.txt?" });
		await expect(dialog).toContainText("removed from your cloud storage");
		await dialog.getByRole("button", { name: "Delete", exact: true }).click();
		await expect(names(page)).toHaveText(["budget.csv"]);
		await expect(page.getByRole("button", { name: "More for budget.csv" })).toBeFocused();
	});

	test("files are put in folders, uploaded there and found again", async ({ page }) => {
		await page.goto("/files");
		await page.getByRole("button", { name: "New folder" }).click();
		const dialog = page.getByRole("dialog", { name: "New folder" });
		await dialog.getByLabel("Name").fill("Pictures");
		await dialog.getByRole("button", { name: "Create" }).click();
		await expect(names(page)).toHaveText(["Pictures", "budget.csv", "plan.txt"]);

		// A right-click opens a row's menu too.
		await row(page, "plan.txt").click({ button: "right" });
		await cloud(page).getByRole("button", { name: "Move", exact: true }).click();
		const move = page.getByRole("dialog", { name: "Move plan.txt" });
		await expect(move.getByRole("button", { name: "Move here" })).toBeDisabled();
		await move.getByRole("button", { name: "Pictures" }).click();
		await expectAccessible(page);
		await move.getByRole("button", { name: "Move here" }).click();
		await expect(names(page)).toHaveText(["Pictures", "budget.csv"]);

		await row(page, "Pictures").getByRole("link").click();
		await expect(page).toHaveURL(/\/files\?folder=/);
		await expect(names(page)).toHaveText(["plan.txt"]);
		const chooser = page.waitForEvent("filechooser");
		await page.getByRole("button", { name: "Upload" }).click();
		await (await chooser).setFiles([
			testFile("dot.png", PIXEL, "image/png"),
			testFile("plan.txt", "Another plan", "text/plain"),
		]);
		await expect(names(page)).toHaveText(["plan (2).txt", "dot.png", "plan.txt"]);
		await expectAccessible(page);
		await row(page, "dot.png")
			.getByRole("button", { name: /^dot\.png/ })
			.click();
		await expect(page.getByRole("img", { name: "dot.png" })).toBeVisible();
		await page.keyboard.press("Escape");

		await page.goBack();
		await expect(names(page)).toHaveText(["Pictures", "budget.csv"]);
		await page.getByRole("searchbox", { name: "Search files" }).fill("dot");
		await expect(row(page, "dot.png")).toContainText("Pictures");
		await page.getByRole("searchbox", { name: "Search files" }).fill("");
		await choose(page, "Pictures", "Delete");
		const remove = page.getByRole("dialog", { name: "Delete Pictures?" });
		await expect(remove).toContainText("The 3 files in it are deleted too.");
		await remove.getByRole("button", { name: "Delete", exact: true }).click();
		await expect(names(page)).toHaveText(["budget.csv"]);
	});

	test("any app saves to the cloud and opens from it", async ({ page }) => {
		const example = await openTool(page, "example");
		await example.getByRole("button", { name: "Open files" }).click();
		const open = page.getByRole("dialog", { name: "Open files" });
		await open.getByRole("button", { name: "plan.txt" }).click();
		await expectAccessible(page);
		await open.getByRole("button", { name: "Open 1 file" }).click();
		await expect(example.getByRole("cell", { name: "plan.txt" })).toBeVisible();

		await example.getByRole("button", { name: "Save report" }).click();
		const save = page.getByRole("dialog", { name: "Save file" });
		await expect(save.getByRole("radio", { name: "Openware cloud" })).toBeChecked();
		await save.getByLabel("Name", { exact: true }).fill("sums");
		await expectAccessible(page);
		await save.getByRole("button", { name: "Save", exact: true }).click();
		await expect(toast(page, "Saved sums.txt to your cloud files")).toBeVisible();
		await page.goto("/files");
		await expect(names(page)).toHaveText(["sums.txt", "budget.csv", "plan.txt"]);
	});
});
