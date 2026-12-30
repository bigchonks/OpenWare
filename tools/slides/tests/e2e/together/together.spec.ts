import { expect, fixtureFile, test } from "@openware/e2e";
import type { BrowserContext, FrameLocator, Page, WebSocketRoute } from "@playwright/test";

const slides = (tool: FrameLocator) => tool.getByRole("listbox", { name: "Slides" });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const toolOn = (page: Page) => page.frameLocator('iframe[data-tool="slides"]');
const title = (tool: FrameLocator) =>
	editor(tool).getByRole("group", { name: "Title 1", exact: true }).locator("p");
const titleText = (tool: FrameLocator) =>
	editor(tool).getByRole("textbox", { name: "Title 1", exact: true });

/** The saved presentation that both people open, and the room they meet in. */
interface Shared {
	session: Record<string, unknown> | undefined;
	version: number;
	people: Map<WebSocketRoute, object>;
}

const say = (to: WebSocketRoute, message: object) => to.send(JSON.stringify(message));

/** Lets a page into the room, and tells it what everybody has. */
function welcome(shared: Shared, page: WebSocketRoute, name: string): void {
	shared.people.set(page, { id: name, person: name, name, role: "edit" });
	const people = [...shared.people.values()];
	const { title: named, state } = shared.session ?? {};
	const version = { version: shared.version, mark: String(shared.version) };
	const about = { you: name, role: "edit", title: named, files: [], people, state };
	say(page, { type: "welcome", ...version, ...about });
}

/** Takes a page's change when it was made from the latest version, and tells everybody else. */
function passOn(
	shared: Shared,
	from: WebSocketRoute,
	change: { base: number; mark: string },
): void {
	if (change.base !== shared.version) return;
	shared.version += 1;
	const next = { version: shared.version, mark: change.mark };
	for (const one of shared.people.keys())
		say(one, one === from ? { type: "taken", ...next } : { ...change, ...next });
}

/** Answers one page's messages as the room does. */
function hear(shared: Shared, from: WebSocketRoute, name: string, data: string): void {
	const message = data === "ping" ? { type: data } : JSON.parse(data);
	if (message.type === "ping") from.send("pong");
	if (message.type === "hello") welcome(shared, from, name);
	if (message.type === "edit") passOn(shared, from, message);
}

/** Signs a person in to an account that has the shared presentation. */
async function signIn(context: BrowserContext, name: string, shared: Shared): Promise<void> {
	const user = { id: name, displayName: name, plan: "free" };
	await context.route("**/api/me", (route) =>
		route.fulfill({ json: { user, methods: {}, live: true } }),
	);
	await context.route("**/api/work-sessions", (route) =>
		route.fulfill({ json: shared.session === undefined ? [] : [shared.session] }),
	);
	await context.route("**/api/work-sessions/*", async (route) => {
		const request = route.request();
		if (request.method() === "PATCH") return route.fulfill({ status: 409, json: {} });
		if (request.method() === "PUT") {
			const id = new URL(request.url()).pathname.split("/").at(-1);
			const about = { id, size: 1, createdAt: 1, modifiedAt: 1, shared: true };
			shared.session = { ...about, missing: [], ...request.postDataJSON() };
		}
		await route.fulfill({ json: shared.session });
	});
	await context.routeWebSocket("**/api/live/*", (socket) => {
		socket.onMessage((data) => hear(shared, socket, name, String(data)));
	});
}

/** Opens deck.pptx on the first page, and the same presentation on a second person's page. */
async function openTogether(page: Page, tool: FrameLocator, shared: Shared): Promise<Page> {
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	const chooser = page.waitForEvent("filechooser");
	await page.getByRole("button", { name: "From this device", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(title(tool)).toHaveText("Quarterly review");
	await expect.poll(() => shared.people.size).toBe(1);
	const context = await page.context().browser()?.newContext();
	if (context === undefined) throw new Error("The page has no browser");
	await signIn(context, "Grace", shared);
	const other = await context.newPage();
	await other.goto(page.url());
	await expect.poll(() => shared.people.size).toBe(2);
	await expect(title(toolOn(other))).toHaveText("Quarterly review");
	return other;
}

test("shows each person the other's changes, and leaves both where they are", async ({
	page,
	openTool,
}) => {
	const shared: Shared = { session: undefined, version: 1, people: new Map() };
	await signIn(page.context(), "Ada", shared);
	const mine = await openTool("slides");
	const other = await openTogether(page, mine, shared);
	const theirs = toolOn(other);
	const count = await slides(mine).getByRole("option").count();

	await title(mine).click();
	await page.keyboard.press("End");
	await page.keyboard.type(" of");
	await expect(title(theirs)).toHaveText("Quarterly review of");

	await slides(theirs).getByRole("option").first().click();
	await other.keyboard.press("Control+m");
	await expect(slides(mine).getByRole("option")).toHaveCount(count + 1);
	await expect(titleText(mine)).toBeFocused();
	await page.keyboard.type(" sales");
	await expect(title(mine)).toHaveText("Quarterly review of sales");

	await expect(slides(theirs).getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
	await slides(theirs).getByRole("option").first().click();
	await expect(title(theirs)).toHaveText("Quarterly review of sales");
	await other.context().close();
});

test("undoes a person's own change and keeps the other's", async ({ page, openTool }) => {
	const shared: Shared = { session: undefined, version: 1, people: new Map() };
	await signIn(page.context(), "Ada", shared);
	const mine = await openTool("slides");
	const other = await openTogether(page, mine, shared);
	const theirs = toolOn(other);
	const count = await slides(mine).getByRole("option").count();

	await slides(mine).getByRole("option").first().click();
	await page.keyboard.press("Control+m");
	await expect(slides(theirs).getByRole("option")).toHaveCount(count + 1);
	await title(theirs).click();
	await other.keyboard.press("End");
	await other.keyboard.type(" of sales");
	await slides(mine).getByRole("option").first().click();
	await expect(title(mine)).toHaveText("Quarterly review of sales");

	await page.keyboard.press("Control+z");
	await expect(slides(mine).getByRole("option")).toHaveCount(count);
	await expect(slides(theirs).getByRole("option")).toHaveCount(count);
	await expect(title(theirs)).toHaveText("Quarterly review of sales");
	await other.context().close();
});
