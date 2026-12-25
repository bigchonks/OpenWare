import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { BrowserContext, FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const picture = (tool: FrameLocator) => tool.getByRole("group", { name: "Picture 1", exact: true });
const press = (page: Page) => page.frameLocator('iframe[data-tool="press"]');

/** The sessions that an account holds, by the paths that the shell keeps them at. */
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

test("reopens a session with its text and pictures, and names a picture that another device lacks", async ({
	browser,
	page,
	openTool,
}) => {
	const account: Account = new Map();
	await signInTo(page.context(), account);
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "Insert Picture", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("press", "photo.png"));
	await expect(picture(tool)).toBeVisible();
	const size = await picture(tool).boundingBox();
	await expect.poll(() => JSON.stringify([...account.values()])).toContain("photo.png");

	await page.reload();
	await expect(pages(press(page))).toContainText("Plan");
	await expect(picture(press(page)).locator("image")).toBeVisible();
	await expect(press(page).getByRole("alert")).toHaveCount(0);

	const context = await browser.newContext();
	await signInTo(context, account);
	const elsewhere = await context.newPage();
	await elsewhere.goto(page.url());
	const other = press(elsewhere);
	await expect(other.getByRole("alert")).toHaveText("photo.png is not on this device.");
	await expect(pages(other)).toContainText("Plan");
	await expect(picture(other)).toHaveText("Picture 1");
	const kept = await picture(other).boundingBox();
	expect(kept?.width).toBeCloseTo(size?.width ?? 0, 0);
	expect(kept?.height).toBeCloseTo(size?.height ?? 0, 0);
	await expectAccessible(elsewhere);
	await context.close();
});
