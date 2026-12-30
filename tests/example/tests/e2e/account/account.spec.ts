import { expect, test } from "@openware/e2e";

test("shows the signed-in user and plan from the shell", async ({ signIn, openTool }) => {
	const user = await signIn({ name: "Ada Lovelace" });
	const tool = await openTool("example");
	await expect(tool.getByTestId("plan")).toHaveText(`${user.displayName} (Free plan)`);
	await expect(tool.getByText("Server rendering needs the Openware plan.")).toBeVisible();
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

test("leaves sign-in to Openware when a signed-out person saves to the cloud", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("example");
	await expect(tool.getByText("Sign in to keep files in the cloud.")).toBeVisible();
	await tool.getByRole("button", { name: "Save note to cloud" }).click();
	const dialog = page.getByRole("dialog", { name: "Sign in to Openware" });
	await expect(dialog).toBeVisible();
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(tool.getByRole("alert")).toContainText("Sign in to use cloud storage");
});

test("queues a render job", async ({ page, openTool }) => {
	const tool = await openTool("example");
	await tool.getByRole("button", { name: "Queue render" }).click();
	await expect(
		page.getByRole("status").filter({ hasText: /Render job render-\d+ queued/ }),
	).toBeVisible();
});

test("takes the shell's theme", async ({ openTool }) => {
	const tool = await openTool("example");
	await expect(tool.getByTestId("theme")).toHaveText("Theme: dark");
	await expect(tool.locator("html")).toHaveAttribute("data-theme", "dark");
});
