import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { addCloudFile, signIn, testFile } from "@suite/e2e";
import { keepSample, openCloudFiles, SAMPLE } from "./helpers.ts";

test("a device file is deleted only after the user confirms", async ({ page }) => {
	await keepSample(page);
	await page.goto("/files");
	const panel = page.getByRole("tabpanel", { name: "On this device" });
	await expect(panel.getByRole("heading", { name: "Receiver" })).toBeVisible();
	const remove = panel.getByRole("button", { name: `Delete ${SAMPLE.path}` });
	const dialog = page.getByRole("dialog", { name: "Delete file" });

	await remove.click();
	await expect(dialog).toContainText("Request from Suite");
	await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await expect(dialog).toBeHidden();
	await expect(remove).toBeVisible();

	await remove.click();
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(dialog).toBeHidden();
	await expect(remove).toBeVisible();

	await remove.click();
	await dialog.getByRole("button", { name: "Delete", exact: true }).click();
	await expect(panel.getByText("No tool has stored any files.")).toBeVisible();
});

test("the arrow keys move between the file tabs", async ({ page }) => {
	await page.goto("/files");
	const device = page.getByRole("tab", { name: "On this device" });
	const cloud = page.getByRole("tab", { name: "Cloud" });
	await expect(device).toHaveAttribute("aria-selected", "true");

	await device.press("ArrowRight");
	await expect(cloud).toBeFocused();
	await expect(cloud).toHaveAttribute("aria-selected", "true");
	await expect(page.getByRole("tabpanel", { name: "Cloud" })).toBeVisible();

	await cloud.press("ArrowLeft");
	await expect(device).toBeFocused();
	await expect(page.getByRole("tabpanel", { name: "On this device" })).toBeVisible();
});

test("the Cloud tab asks a signed-out visitor to sign in", async ({ page }) => {
	const panel = await openCloudFiles(page);
	await expect(page.getByRole("tab", { name: "Cloud" })).toHaveAttribute("aria-selected", "true");
	await expect(
		panel.getByRole("heading", { name: "Sign in to see your cloud files" }),
	).toBeVisible();
	await page.reload();
	await expect(page.getByRole("tab", { name: "Cloud" })).toHaveAttribute("aria-selected", "true");

	await panel.getByRole("link", { name: "Sign in" }).click();
	await expect(page).toHaveURL(/\/account$/);
	await expect(page.getByRole("button", { name: "Sign in with a passkey" })).toBeVisible();
});

test.describe("signed in", () => {
	test.beforeEach(async ({ page }) => {
		await signIn(page, { name: "Files Tester" });
		await addCloudFile(page, testFile("plan.txt", "The plan", "text/plain"));
		await addCloudFile(page, testFile("budget.csv", "a,b\n1,2\n", "text/csv"));
	});

	test("the Cloud tab lists the account's files", async ({ page }) => {
		const panel = await openCloudFiles(page);
		await expect(panel.getByRole("button", { name: /^Delete / })).toHaveCount(2);
		await expect(panel.getByRole("button", { name: "Delete plan.txt" })).toBeVisible();
		await expect(panel.getByRole("button", { name: "Delete budget.csv" })).toBeVisible();
		await expect(panel.getByText("2 files")).toBeVisible();
		await expect(panel.getByRole("progressbar", { name: "Cloud storage used" })).toBeVisible();
	});

	test("a cloud file downloads with its name and contents", async ({ page }) => {
		const panel = await openCloudFiles(page);
		const download = page.waitForEvent("download");
		await panel.getByRole("button", { name: "Download plan.txt" }).click();
		const file = await download;
		expect(file.suggestedFilename()).toBe("plan.txt");
		expect(await readFile(await file.path(), "utf8")).toBe("The plan");
	});

	test("a cloud file is deleted after the user confirms", async ({ page }) => {
		const panel = await openCloudFiles(page);
		await panel.getByRole("button", { name: "Delete plan.txt" }).click();
		const dialog = page.getByRole("dialog", { name: "Delete file" });
		await expect(dialog).toContainText("Delete plan.txt from your cloud storage?");
		await dialog.getByRole("button", { name: "Delete", exact: true }).click();
		await expect(panel.getByRole("button", { name: "Delete plan.txt" })).toHaveCount(0);
		await expect(panel.getByRole("button", { name: "Delete budget.csv" })).toBeVisible();
		await expect(panel.getByText("1 file", { exact: true })).toBeVisible();
	});
});
