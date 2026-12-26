import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { BrowserContext, FrameLocator, Page } from "@playwright/test";

const slides = (tool: FrameLocator) => tool.getByRole("listbox", { name: "Slides" });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const picture = (tool: FrameLocator) =>
	editor(tool).getByRole("group", { name: "Picture 3", exact: true });
const toolOn = (page: Page) => page.frameLocator('iframe[data-tool="slides"]');

/** The sessions of an account, by the addresses the shell keeps them at. */
type Account = Map<string, object>;

/** Signs a device in to an account that this test plays, as the shell keeps sessions only in one. */
async function signInTo(context: BrowserContext, account: Account): Promise<void> {
	const user = { id: "u", displayName: "Ada", plan: "free" };
	await context.route("**/api/me", (route) => route.fulfill({ json: { user, methods: {} } }));
	await context.route("**/api/work-sessions", (route) =>
		route.fulfill({ json: [...account.values()] }),
	);
	await context.route("**/api/work-sessions/*", async (route) => {
		const request = route.request();
		const path = new URL(request.url()).pathname;
		if (request.method() === "PUT") {
			const times = { size: 1, createdAt: 1, modifiedAt: 1 };
			account.set(path, { id: path.split("/").at(-1), ...times, ...request.postDataJSON() });
		}
		await route.fulfill({ json: account.get(path) });
	});
}

test("reopens a session as it was, and names a picture that another device lacks", async ({
	browser,
	page,
	openTool,
}) => {
	const account: Account = new Map();
	await signInTo(page.context(), account);
	const tool = await openTool("slides");
	await expect(slides(tool).getByRole("option")).toHaveCount(1);
	await slides(tool).getByRole("option").first().click();
	await page.keyboard.press("Control+m");
	await expect(slides(tool).getByRole("option")).toHaveCount(2);
	await slides(tool).getByRole("option").first().click();
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Insert Picture", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "photo.png"));
	await expect(picture(tool)).toBeVisible();
	const size = await picture(tool).boundingBox();
	await expect.poll(() => JSON.stringify([...account.values()])).toContain("photo.png");

	await page.reload();
	await expect(slides(toolOn(page)).getByRole("option")).toHaveCount(2);
	await expect(picture(toolOn(page))).toBeVisible();
	await expect(toolOn(page).getByRole("alert")).toHaveCount(0);

	const context = await browser.newContext();
	await signInTo(context, account);
	const elsewhere = await context.newPage();
	await elsewhere.goto(page.url());
	const other = toolOn(elsewhere);
	await expect(other.getByRole("alert")).toHaveText("photo.png is not on this device.");
	const kept = await picture(other).boundingBox();
	expect((kept?.width ?? 0) / (kept?.height ?? 1)).toBeCloseTo(
		(size?.width ?? 0) / (size?.height ?? 1),
		1,
	);
	await expectAccessible(elsewhere);
	await context.close();
});
