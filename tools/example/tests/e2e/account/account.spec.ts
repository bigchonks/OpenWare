import { expect, test } from "@suite/e2e";

test("shows the signed-in user and plan from the shell", async ({ signIn, openTool }) => {
	const user = await signIn({ name: "Ada Lovelace" });
	const tool = await openTool("example");
	await expect(tool.getByTestId("plan")).toHaveText(`${user.displayName} (Free plan)`);
	await expect(tool.getByText("Server rendering needs the Suite plan.")).toBeVisible();
});

test("saves to the cloud and opens the file through the shell's picker", async ({
	page,
	signIn,
	openTool,
}) => {
	await signIn();
	const tool = await openTool("example");
	await tool.getByRole("button", { name: "Save note to cloud" }).click();
	await expect(page.getByRole("status").filter({ hasText: "Saved to cloud" })).toBeVisible();
	await expect(tool.getByRole("list", { name: "Cloud files" }).getByRole("listitem")).toHaveCount(
		1,
	);

	await tool.getByRole("button", { name: "Open from cloud" }).click();
	const picker = page.getByRole("dialog", { name: "Open from cloud" });
	await picker.getByRole("button", { name: /^note-.*\.txt$/ }).click();
	await expect(tool.getByTestId("opened")).toContainText("Saved from the example tool");
});

test("queues a render job", async ({ page, openTool }) => {
	const tool = await openTool("example");
	await tool.getByRole("button", { name: "Queue render" }).click();
	await expect(
		page.getByRole("status").filter({ hasText: /Render job render-\d+ queued/ }),
	).toBeVisible();
});

test("follows the shell theme", async ({ page, openTool }) => {
	const tool = await openTool("example");
	await page.getByLabel("Theme").selectOption("dark");
	await expect(tool.getByTestId("theme")).toHaveText("Theme: dark");
	await page.getByLabel("Theme").selectOption("light");
	await expect(tool.getByTestId("theme")).toHaveText("Theme: light");
	await expect(tool.locator("html")).toHaveAttribute("data-theme", "light");
});
